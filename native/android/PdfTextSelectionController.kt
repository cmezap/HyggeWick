package com.kishannareshpal.expopdf

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PointF
import android.graphics.Rect
import android.graphics.RectF
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.view.MotionEvent
import android.widget.Toast
import com.github.barteksc.pdfviewer.PDFView
import com.github.barteksc.pdfviewer.listener.OnDrawListener
import io.legere.pdfiumandroid.PdfDocument
import io.legere.pdfiumandroid.PdfPage
import io.legere.pdfiumandroid.PdfTextPage
import io.legere.pdfiumandroid.PdfiumCore
import io.legere.pdfiumandroid.util.AlreadyClosedBehavior
import io.legere.pdfiumandroid.util.Config
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.max
import kotlin.math.min

/** Native PDF text selection. Coordinates emitted to JS are normalized page-local values. */
internal class PdfTextSelectionController(
  private val context: Context,
  private val pdfView: PDFView,
  private val onSelection: (Map<String, Any>) -> Unit,
  private val onCancelled: (Map<String, Any>) -> Unit,
  private val onHighlightTapped: (Map<String, Any>) -> Unit,
  private val onUnavailable: (Map<String, Any>) -> Unit,
) {
  private data class NormalizedRect(val left: Float, val top: Float, val right: Float, val bottom: Float)
  private data class Highlight(val id: String, val page: Int, val color: Int, val rects: List<NormalizedRect>)
  private data class PageTransform(val pageToView: Matrix, val viewToPage: Matrix, val width: Float, val height: Float)
  private data class Selection(
    val page: Int,
    val baseStart: Int,
    val baseEnd: Int,
    val start: Int,
    val end: Int,
    val text: String,
    val rotation: Int,
    val rects: List<NormalizedRect>,
    val previewRects: List<NormalizedRect>,
  )
  private enum class Endpoint { START, END }
  private data class Handle(val endpoint: Endpoint, val anchor: PointF, val center: PointF, val textPoint: PointF)
  private data class HandleDrag(
    val endpoint: Endpoint,
    val pointerId: Int,
    val downX: Float,
    val downY: Float,
    val offsetX: Float,
    val offsetY: Float,
    val page: PdfPage,
    val textPage: PdfTextPage,
    var lastUpdate: Long,
    var moved: Boolean = false,
  )

  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val visiblePages = ConcurrentHashMap<Int, PageTransform>()
  private val highlights = mutableListOf<Highlight>()
  private val highlightPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val selectionPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = Color.argb(105, 143, 189, 235) }
  private val handlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(48, 114, 205) }
  private val handleOutline = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
  private val density get() = context.resources.displayMetrics.density
  private var loadJob: Job? = null
  private var loadGeneration = 0
  private var document: PdfDocument? = null
  private var selection: Selection? = null
  private var handleDrag: HandleDrag? = null
  private var handleGestureCaptured = false
  private var selectedHighlightId: String? = null
  private var clearToken: Int? = null
  private var highlightsJson = "[]"

  val drawListener = OnDrawListener { canvas, pageWidth, pageHeight, pageIndex ->
    if (pageWidth <= 0f || pageHeight <= 0f) return@OnDrawListener
    val pageToView = Matrix(canvas.matrix)
    val viewToPage = Matrix()
    if (pageToView.invert(viewToPage)) {
      visiblePages[pageIndex] = PageTransform(pageToView, viewToPage, pageWidth, pageHeight)
    }
    drawPage(canvas, pageWidth, pageHeight, pageIndex)
  }

  fun load(uri: Uri, password: String?) {
    releaseDocument()
    val generation = ++loadGeneration
    loadJob = scope.launch {
      var descriptor: ParcelFileDescriptor? = null
      try {
        descriptor = openDescriptor(uri)
        val core = PdfiumCore(context, Config(alreadyClosedBehavior = AlreadyClosedBehavior.IGNORE))
        val opened = core.newDocument(descriptor, password)
        descriptor = null // PdfDocument owns the descriptor and closes it in close().
        pdfView.post {
          if (generation == loadGeneration) document = opened else opened.close()
        }
      } catch (_: Throwable) {
        descriptor?.close()
        pdfView.post {
          if (generation == loadGeneration) onUnavailable(mapOf("reason" to "text_index_unavailable"))
        }
      }
    }
  }

  private fun openDescriptor(uri: Uri): ParcelFileDescriptor {
    return if (uri.scheme == "file") {
      val path = uri.path ?: throw IllegalArgumentException("PDF file URI has no path")
      ParcelFileDescriptor.open(File(path), ParcelFileDescriptor.MODE_READ_ONLY)
    } else {
      context.contentResolver.openFileDescriptor(uri, "r")
        ?: throw IllegalArgumentException("Could not open PDF descriptor")
    }
  }

  fun setHighlights(json: String?) {
    val nextJson = json ?: "[]"
    if (nextJson == highlightsJson) return
    highlightsJson = nextJson
    highlights.clear()
    try {
      val array = JSONArray(nextJson)
      for (i in 0 until array.length()) {
        val item = array.getJSONObject(i)
        val rectArray = item.getJSONArray("rects")
        val rects = (0 until rectArray.length()).mapNotNull { index ->
          val rect = rectArray.optJSONObject(index) ?: return@mapNotNull null
          NormalizedRect(
            rect.optDouble("left", Double.NaN).toFloat(), rect.optDouble("top", Double.NaN).toFloat(),
            rect.optDouble("right", Double.NaN).toFloat(), rect.optDouble("bottom", Double.NaN).toFloat(),
          ).takeIf { it.left.isFinite() && it.top.isFinite() && it.right.isFinite() && it.bottom.isFinite() }
        }
        if (rects.isNotEmpty()) {
          highlights.add(Highlight(item.getString("id"), item.getInt("page"), Color.parseColor(item.getString("color")), rects))
        }
      }
    } catch (_: Exception) {
      highlights.clear()
    }
    pdfView.invalidate()
  }

  fun clearSelection(token: Int?) {
    if (token == null || token == clearToken) return
    clearToken = token
    cancelSelection("cleared")
  }

  fun requestCopy(json: String?) {
    if (json.isNullOrBlank()) return
    try {
      val request = JSONObject(json)
      val text = request.optString("text").trim()
      if (text.isNotEmpty()) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("HyggeWick", text))
        Toast.makeText(context, "Texto copiado", Toast.LENGTH_SHORT).show()
      }
    } catch (_: Exception) {
      // Invalid bridge payloads are ignored; selection remains active.
    }
  }

  fun onHandleTouch(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      handleGestureCaptured = false
      finishHandleDrag()
      val current = selection ?: return false
      val doc = document ?: return false
      val transform = visiblePages[current.page] ?: return false
      val point = floatArrayOf(event.x, event.y)
      transform.viewToPage.mapPoints(point)
      val handle = selectionHandles(current, transform.width, transform.height)
        .minByOrNull { distanceSquared(it.center, point[0], point[1]) } ?: return false
      val hitRadius = 22f * density
      if (distanceSquared(handle.center, point[0], point[1]) > hitRadius * hitRadius) return false
      val textPoint = floatArrayOf(handle.textPoint.x, handle.textPoint.y)
      transform.pageToView.mapPoints(textPoint)
      val page = runCatching { doc.openPage(current.page) }.getOrNull() ?: return false
      val textPage = runCatching { page.openTextPage() }.getOrNull()
      if (textPage == null) {
        runCatching { page.close() }
        return false
      }
      handleDrag = HandleDrag(
        handle.endpoint, event.getPointerId(0), event.x, event.y,
        textPoint[0] - event.x, textPoint[1] - event.y, page, textPage, event.eventTime,
      )
      handleGestureCaptured = true
      pdfView.parent?.requestDisallowInterceptTouchEvent(true)
      return true
    }

    if (!handleGestureCaptured) return false
    val drag = handleDrag
    when (event.actionMasked) {
      MotionEvent.ACTION_MOVE -> {
        if (drag != null && event.eventTime - drag.lastUpdate >= 24) {
          val pointer = event.findPointerIndex(drag.pointerId)
          if (pointer >= 0) {
            drag.lastUpdate = event.eventTime
            moveHandle(drag, event.getX(pointer), event.getY(pointer))
          }
        }
      }
      MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_UP -> {
        val pointer = event.actionIndex
        if (drag != null && event.getPointerId(pointer) == drag.pointerId) {
          moveHandle(drag, event.getX(pointer), event.getY(pointer))
          finishHandleDrag()
        }
      }
      MotionEvent.ACTION_CANCEL -> finishHandleDrag()
    }
    if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
      handleGestureCaptured = false
      pdfView.parent?.requestDisallowInterceptTouchEvent(false)
    }
    return true
  }

  private fun distanceSquared(point: PointF, x: Float, y: Float): Float {
    val dx = point.x - x
    val dy = point.y - y
    return dx * dx + dy * dy
  }

  private fun finishHandleDrag() {
    val drag = handleDrag ?: return
    handleDrag = null
    runCatching { drag.textPage.close() }
    runCatching { drag.page.close() }
    selection = selection?.let { it.copy(baseStart = it.start, baseEnd = it.end) }
  }

  private fun moveHandle(drag: HandleDrag, x: Float, y: Float) {
    val current = selection ?: return
    val transform = visiblePages[current.page] ?: return
    if (!drag.moved && kotlin.math.abs(x - drag.downX) < density && kotlin.math.abs(y - drag.downY) < density) return
    drag.moved = true
    val point = floatArrayOf(x + drag.offsetX, y + drag.offsetY)
    transform.viewToPage.mapPoints(point)
    val next = runCatching {
      val index = characterAt(drag.page, drag.textPage, transform, PointF(
        point[0].coerceIn(0f, transform.width),
        point[1].coerceIn(0f, transform.height),
      ))
      if (index < 0) return@runCatching null
      val start = if (drag.endpoint == Endpoint.START) min(index, current.end - 1) else current.start
      val end = if (drag.endpoint == Endpoint.END) max(index + 1, current.start + 1) else current.end
      if (start == current.start && end == current.end) return@runCatching null
      buildSelection(drag.page, drag.textPage, current.page, start, end, current.baseStart, current.baseEnd)
    }.getOrNull() ?: return
    showSelection(next, "changed")
  }

  private fun showSelection(next: Selection, phase: String) {
    selection = next
    pdfView.invalidate()
    val transform = visiblePages[next.page]
    val top = floatArrayOf(0f, next.rects.first().top * (transform?.height ?: 0f))
    transform?.pageToView?.mapPoints(top)
    onSelection(mapOf(
      "pageIndex" to next.page,
      "startIndex" to next.start,
      "endIndex" to next.end,
      "text" to next.text,
      "pageRotation" to next.rotation,
      "coordinateSpace" to "normalizedPageTopLeft",
      "phase" to phase,
      "menuAtBottom" to (top[1] < pdfView.height / 2f),
      "rects" to next.rects.map { rect -> mapOf(
        "left" to rect.left.toDouble(), "top" to rect.top.toDouble(),
        "right" to rect.right.toDouble(), "bottom" to rect.bottom.toDouble(),
      ) },
    ))
  }

  fun onLongPress(event: MotionEvent) {
    val document = document ?: return
    val hit = findTextHit(document, event.x, event.y)
    if (hit == null) {
      onUnavailable(mapOf("reason" to if (document.isClosed) "text_index_unavailable" else "no_text_at_point"))
      return
    }
    val pageSelection = withTextPage(document, hit.page) { page, textPage ->
      val count = textPage.textPageCountChars()
      if (count <= 0 || hit.charIndex !in 0 until count) return@withTextPage null
      val bounds = wordBounds(textPage, hit.charIndex, count)
      buildSelection(page, textPage, hit.page, bounds.first, bounds.last + 1)
    }
    if (pageSelection == null) {
      onUnavailable(mapOf("reason" to "no_text_at_point", "pageIndex" to hit.page))
      return
    }
    showSelection(pageSelection, "started")
  }

  fun onTap(event: MotionEvent): Boolean {
    val document = document ?: return false
    val visibleHit = pageLocalHit(event.x, event.y)
    if (visibleHit == null) {
      if (selection != null) cancelSelection("outside_document")
      dismissSelectedHighlight()
      return false
    }
    val existingSelection = selection
    if (existingSelection != null) {
      if (visibleHit.first != existingSelection.page) {
        cancelSelection("page_changed")
        return false
      }
      val hit = findTextHit(document, event.x, event.y, visibleHit)
      if (hit == null) {
        cancelSelection("outside_text")
        return false
      }
      val next = withTextPage(document, hit.page) { page, textPage ->
        val count = textPage.textPageCountChars()
        if (count <= 0 || hit.charIndex !in 0 until count) return@withTextPage null
        val endpoint = wordBounds(textPage, hit.charIndex, count)
        val start = if (endpoint.last < existingSelection.baseStart) endpoint.first else existingSelection.baseStart
        val end = if (endpoint.first >= existingSelection.baseEnd) endpoint.last + 1 else existingSelection.baseEnd
        buildSelection(page, textPage, hit.page, start, end, existingSelection.baseStart, existingSelection.baseEnd)
      } ?: return false
      showSelection(next, "changed")
      return true
    }

    val local = visibleHit.second
    val transform = visiblePages[visibleHit.first] ?: return false
    val normalizedX = local.x / transform.width
    val normalizedY = local.y / transform.height
    val highlight = highlights.firstOrNull { item ->
      item.page == visibleHit.first + 1 && item.rects.any { normalizedX in it.left..it.right && normalizedY in it.top..it.bottom }
    }
    if (highlight != null) {
      selectedHighlightId = highlight.id
      onHighlightTapped(mapOf("id" to highlight.id, "page" to highlight.page))
      return true
    }
    dismissSelectedHighlight()
    return false
  }

  private fun dismissSelectedHighlight() {
    val id = selectedHighlightId ?: return
    selectedHighlightId = null
    onCancelled(mapOf("pageIndex" to 0, "reason" to "highlight_dismissed", "highlightId" to id))
  }

  private data class TextHit(val page: Int, val charIndex: Int)

  private fun pageLocalHit(x: Float, y: Float): Pair<Int, PointF>? {
    for ((pageIndex, transform) in visiblePages.entries.sortedBy { it.key }) {
      val point = floatArrayOf(x, y)
      transform.viewToPage.mapPoints(point)
      if (point[0] >= 0f && point[1] >= 0f && point[0] <= transform.width && point[1] <= transform.height) {
        return pageIndex to PointF(point[0], point[1])
      }
    }
    return null
  }

  private fun findTextHit(
    document: PdfDocument,
    x: Float,
    y: Float,
    knownHit: Pair<Int, PointF>? = null,
  ): TextHit? {
    val pageHit = knownHit ?: pageLocalHit(x, y) ?: return null
    val transform = visiblePages[pageHit.first] ?: return null
    return withTextPage(document, pageHit.first) { page, textPage ->
      val charIndex = characterAt(page, textPage, transform, pageHit.second)
      if (charIndex < 0) null else TextHit(pageHit.first, charIndex)
    }
  }

  private fun characterAt(page: PdfPage, textPage: PdfTextPage, transform: PageTransform, point: PointF): Int {
    val rotation = page.getPageRotation().coerceIn(0, 3)
    val pagePoint = page.mapDeviceCoordsToPage(
      0, 0, transform.width.toInt().coerceAtLeast(1), transform.height.toInt().coerceAtLeast(1), rotation,
      point.x.toInt(), point.y.toInt(),
    )
    val pageWidthPoints = page.getPageWidthPoint().toFloat().coerceAtLeast(1f)
    val pageHeightPoints = page.getPageHeightPoint().toFloat().coerceAtLeast(1f)
    val toleranceX = max(1.5, 10.0 * density * pageWidthPoints / transform.width)
    val toleranceY = max(1.5, 10.0 * density * pageHeightPoints / transform.height)
    return textPage.textPageGetCharIndexAtPos(pagePoint.x.toDouble(), pagePoint.y.toDouble(), toleranceX, toleranceY)
  }

  private fun wordBounds(textPage: PdfTextPage, charIndex: Int, count: Int): IntRange {
    fun isWordCharacter(index: Int): Boolean {
      val character = textPage.textPageGetUnicode(index)
      return !character.isWhitespace() && !character.isISOControl()
    }
    var start = charIndex
    var end = charIndex
    if (!isWordCharacter(charIndex)) return charIndex..charIndex
    while (start > 0 && isWordCharacter(start - 1)) start--
    while (end + 1 < count && isWordCharacter(end + 1)) end++
    return start..end
  }

  private fun buildSelection(
    page: PdfPage,
    textPage: PdfTextPage,
    pageIndex: Int,
    start: Int,
    endExclusive: Int,
    baseStart: Int = start,
    baseEnd: Int = endExclusive,
  ): Selection? {
    val count = textPage.textPageCountChars()
    val safeStart = start.coerceIn(0, count)
    val safeEnd = endExclusive.coerceIn(safeStart, count)
    if (safeEnd <= safeStart) return null
    val selectedText = textPage.textPageGetText(safeStart, safeEnd - safeStart)
      ?.replace("\u0000", "")?.trim().orEmpty()
    if (selectedText.isEmpty()) return null
    val transform = visiblePages[pageIndex] ?: return null
    val rotation = page.getPageRotation().coerceIn(0, 3)
    val rectRanges = textPage.textPageGetRectsForRanges(intArrayOf(safeStart, safeEnd - safeStart)).orEmpty()
    val rects = rectRanges.mapNotNull { rangeRect ->
      val device = page.mapRectToDevice(
        0, 0, transform.width.toInt().coerceAtLeast(1), transform.height.toInt().coerceAtLeast(1), rotation, rangeRect.rect,
      )
      device.sort()
      val rect = NormalizedRect(
        (device.left / transform.width).coerceIn(0f, 1f),
        (device.top / transform.height).coerceIn(0f, 1f),
        (device.right / transform.width).coerceIn(0f, 1f),
        (device.bottom / transform.height).coerceIn(0f, 1f),
      )
      rect.takeIf { it.right > it.left && it.bottom > it.top }
    }
    if (rects.isEmpty()) return null
    return Selection(
      pageIndex, baseStart, baseEnd, safeStart, safeEnd, selectedText, rotation,
      rects, mergePreviewRects(rects),
    )
  }

  /** Same line and gap rules as the continuous saved highlight. Keep raw geometry for exact highlights. */
  private fun mergePreviewRects(rects: List<NormalizedRect>): List<NormalizedRect> {
    val lines = mutableListOf<MutableList<NormalizedRect>>()
    for (rect in rects.sortedWith(compareBy({ it.top }, { it.left }))) {
      val line = lines.firstOrNull { candidates ->
        val anchor = candidates.first()
        val overlap = min(anchor.bottom, rect.bottom) - max(anchor.top, rect.top)
        overlap >= min(anchor.bottom - anchor.top, rect.bottom - rect.top) * 0.45f
      }
      if (line == null) lines.add(mutableListOf(rect)) else line.add(rect)
    }
    val merged = mutableListOf<NormalizedRect>()
    for (line in lines) {
      line.sortBy { it.left }
      var current = line.first()
      for (index in 1 until line.size) {
        val next = line[index]
        val gap = max((current.bottom - current.top) * 3.5f, 0.06f)
        if (next.left <= current.right + gap) {
          current = NormalizedRect(current.left, min(current.top, next.top), max(current.right, next.right), max(current.bottom, next.bottom))
        } else {
          merged.add(current)
          current = next
        }
      }
      merged.add(current)
    }
    return merged
  }

  private fun selectionHandles(selection: Selection, width: Float, height: Float): List<Handle> {
    val radius = 8f * density
    fun handle(endpoint: Endpoint, rect: NormalizedRect, edge: Float, direction: Float): Handle {
      val anchor = PointF(edge * width, rect.bottom * height)
      val center = PointF(anchor.x + direction * radius * 0.45f, anchor.y + radius)
      val textX = (anchor.x - direction * density).coerceIn(rect.left * width, rect.right * width)
      return Handle(endpoint, anchor, center, PointF(textX, (rect.top + rect.bottom) * height / 2))
    }
    val first = selection.rects.first()
    val last = selection.rects.last()
    return listOf(handle(Endpoint.START, first, first.left, -1f), handle(Endpoint.END, last, last.right, 1f))
  }

  private inline fun <T> withTextPage(document: PdfDocument, pageIndex: Int, block: (PdfPage, PdfTextPage) -> T): T? {
    return try {
      document.openPage(pageIndex).use { page -> page.openTextPage().use { textPage -> block(page, textPage) } }
    } catch (_: Exception) {
      null
    }
  }

  private fun drawPage(canvas: Canvas, pageWidth: Float, pageHeight: Float, pageIndex: Int) {
    for (highlight in highlights) {
      if (highlight.page != pageIndex + 1) continue
      highlightPaint.color = (highlight.color and 0x00FFFFFF) or (112 shl 24)
      highlight.rects.forEach { rect ->
        canvas.drawRect(rect.left * pageWidth, rect.top * pageHeight, rect.right * pageWidth, rect.bottom * pageHeight, highlightPaint)
      }
    }
    val current = selection
    if (current?.page != pageIndex) return
    current.previewRects.forEach { rect ->
      canvas.drawRect(rect.left * pageWidth, rect.top * pageHeight, rect.right * pageWidth, rect.bottom * pageHeight, selectionPaint)
    }
    val radius = 8f * density
    handlePaint.strokeWidth = 2f * density
    selectionHandles(current, pageWidth, pageHeight).forEach { handle ->
      canvas.drawLine(handle.anchor.x, handle.anchor.y, handle.center.x, handle.center.y, handlePaint)
      canvas.drawCircle(handle.center.x, handle.center.y, radius + density, handleOutline)
      canvas.drawCircle(handle.center.x, handle.center.y, radius, handlePaint)
    }
  }

  private fun cancelSelection(reason: String) {
    val page = selection?.page
    if (page != null) {
      finishHandleDrag()
      selection = null
      onCancelled(mapOf("pageIndex" to page, "reason" to reason))
    }
    dismissSelectedHighlight()
    if (page != null) pdfView.invalidate()
  }

  fun clearForPageChange(pageIndex: Int) {
    if (selection?.page != pageIndex) cancelSelection("page_changed")
    dismissSelectedHighlight()
    visiblePages.keys.removeIf { it !in max(0, pageIndex - 2)..(pageIndex + 2) }
  }

  fun releaseDocument() {
    loadGeneration++
    loadJob?.cancel()
    loadJob = null
    finishHandleDrag()
    selection = null
    if (handleGestureCaptured) {
      handleGestureCaptured = false
      pdfView.parent?.requestDisallowInterceptTouchEvent(false)
    }
    selectedHighlightId = null
    visiblePages.clear()
    document?.close()
    document = null
  }

  fun drawListenerForPages(): OnDrawListener = drawListener
}

package expo.modules.shelfwidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.io.File
import kotlin.math.roundToInt

private const val PIN = "hyggewick.shelf.PIN"
private const val PAGE = "hyggewick.shelf.PAGE"

internal object Shelves {
  fun component(c: Context) = ComponentName(c, ShelfProvider::class.java)
  fun ids(c: Context) = AppWidgetManager.getInstance(c).getAppWidgetIds(component(c))
  fun prefs(c: Context) = c.getSharedPreferences("hw_shelves", Context.MODE_PRIVATE)
  fun config(c: Context, id: Int) = prefs(c).getString("widget$id", null)?.let { JSONObject(it) }
  fun directory(c: Context, token: String): File {
    require(token.matches(Regex("[a-z0-9-]{8,80}")))
    return File(c.noBackupFilesDir, "shelves/$token")
  }

  fun remove(c: Context, id: Int) {
    val old = config(c, id)
    prefs(c).edit().remove("widget$id").remove("page$id").apply()
    old?.let { directory(c, it.getString("token")).deleteRecursively() }
  }

  @Synchronized
  fun bind(c: Context, id: Int, data: JSONObject) {
    require(id in ids(c))
    val old = config(c, id)
    val editor = prefs(c).edit().putString("widget$id", data.toString())
    if (old?.optString("key") != data.optString("key")) editor.remove("page$id")
    editor.apply()
    show(c, id)
    if (old != null && old.getString("token") != data.getString("token")) {
      directory(c, old.getString("token")).deleteRecursively()
    }
  }

  fun publish(c: Context, id: Int, data: JSONObject): Boolean {
    if (id > 0) {
      bind(c, id, data)
      return true
    }
    val manager = AppWidgetManager.getInstance(c)
    if (android.os.Build.VERSION.SDK_INT < 26 || !manager.isRequestPinAppWidgetSupported) return false
    val callback = Intent(c, ShelfProvider::class.java).setAction(PIN)
      .setData(Uri.parse("hwshelf://pin/" + data.getString("token")))
      .putExtra("snapshot", data.toString())
    // Android supplies EXTRA_APPWIDGET_ID only after the launcher confirms the pin.
    val flags = PendingIntent.FLAG_ONE_SHOT or
      (if (android.os.Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
    return manager.requestPinAppWidget(component(c), null, PendingIntent.getBroadcast(c, 0, callback, flags))
  }

  private fun open(c: Context, id: Int, path: String): PendingIntent {
    val intent = requireNotNull(c.packageManager.getLaunchIntentForPackage(c.packageName))
      .setAction(Intent.ACTION_VIEW).setData(Uri.parse("hyggewick:///$path"))
      .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(c, id, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  fun show(c: Context, id: Int) {
    val manager = AppWidgetManager.getInstance(c)
    val data = config(c, id)
    val count = data?.optInt("count", 0) ?: 0
    val views = RemoteViews(c.packageName, R.layout.hw_shelf)
    val choose = open(c, id, "library?widget=$id")
    views.setOnClickPendingIntent(R.id.hw_change, choose)
    views.setOnClickPendingIntent(R.id.hw_medallion, open(c, id, "library"))
    views.setOnClickPendingIntent(R.id.hw_prompt, choose)
    views.setViewVisibility(R.id.hw_prompt, if (count == 0) View.VISIBLE else View.GONE)
    views.setViewVisibility(R.id.hw_body, if (count > 0) View.VISIBLE else View.GONE)
    views.removeAllViews(R.id.hw_track)
    views.setViewVisibility(R.id.hw_track, View.GONE)
    if (data != null && count > 0) {
      val options = manager.getAppWidgetOptions(id)
      val landscape = c.resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
      val width = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH
        else AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 320).coerceAtLeast(180)
      val height = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT
        else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 208).coerceAtLeast(110)
      // Measure the saved shelf without allocating its pixels. Series labels change its height.
      val sample = File(directory(c, data.getString("token")), "0.png")
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(sample.path, bounds)
      val ratio = if (bounds.outWidth > 0 && bounds.outHeight > 0)
        bounds.outHeight.toDouble() / bounds.outWidth else .42
      val available = width - 18
      val target = (available * ratio).roundToInt().coerceAtLeast(1)
      val body = height - 70 // 14 top + 14 cornice + 38 brand + 4 bottom
      val capacity = ((body + target / 5) / target).toInt().coerceIn(1, 3)
      val jumps = count > capacity && body >= 110
      val space = body - (if (jumps) 24 else 0)
      val visible = ((space + target / 5) / target).toInt().coerceIn(1, minOf(3, count))
      val rowHeight = minOf(space / visible, target)
      val shelfWidth = minOf(available, (rowHeight / ratio).roundToInt())
      val density = c.resources.displayMetrics.density
      val side = ((available - shelfWidth) * density / 2).roundToInt()
      val legacyInset = if (android.os.Build.VERSION.SDK_INT < 31)
        ((space - rowHeight * visible) * density / 2).roundToInt().coerceAtLeast(0) else 0
      views.setViewPadding(R.id.hw_body, side, legacyInset, side, legacyInset)
      if (android.os.Build.VERSION.SDK_INT >= 31) {
        views.setViewLayoutHeight(R.id.hw_rows, (rowHeight * visible).toFloat(), android.util.TypedValue.COMPLEX_UNIT_DIP)
      }
      val adapter = Intent(c, ShelfRowsService::class.java)
        .setData(Uri.parse("hwshelf://rows/$id/$rowHeight/" + data.getString("token")))
        .putExtra("id", id).putExtra("height", rowHeight)
      views.setRemoteAdapter(R.id.hw_rows, adapter)
      views.setPendingIntentTemplate(R.id.hw_rows, open(c, id, "library"))
      if (jumps) {
        views.setViewVisibility(R.id.hw_track, View.VISIBLE)
        val stops = minOf(count, ((width - 24) / 32).coerceIn(2, 9))
        for (i in 0 until stops) {
          val position = (i.toLong() * (count - 1) / (stops - 1)).toInt()
          val click = Intent(c, ShelfProvider::class.java).setAction(PAGE)
            .setData(Uri.parse("hwshelf://page/$id/$position"))
          val segment = RemoteViews(c.packageName, R.layout.hw_jump)
          segment.setContentDescription(R.id.hw_jump, "Ir a repisa " + (position + 1) + " de $count")
          segment.setOnClickPendingIntent(R.id.hw_jump, PendingIntent.getBroadcast(c, id, click, PendingIntent.FLAG_IMMUTABLE))
          views.addView(R.id.hw_track, segment)
        }
      }
      val book = data.optString("book")
      views.setContentDescription(R.id.hw_read, "HyggeWick · " + data.optString("label", "Biblioteca"))
      views.setOnClickPendingIntent(R.id.hw_read, open(c, id,
        if (book.isEmpty()) "library" else "reader?bookId=" + Uri.encode(book)))
    } else {
      views.setContentDescription(R.id.hw_read, "HyggeWick · Biblioteca")
      views.setTextViewText(R.id.hw_prompt, if (data != null) data.optString("name") + "\nSin libros · Elegir otro estante"
        else "Elige un estante de Biblioteca")
      views.setOnClickPendingIntent(R.id.hw_read, open(c, id, "library"))
    }
    manager.updateAppWidget(id, views)
  }
}

class ShelfProvider : AppWidgetProvider() {
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: android.os.Bundle) {
    Shelves.show(context, id)
  }

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    ids.forEach { Shelves.show(context, it) }
  }

  override fun onDeleted(context: Context, ids: IntArray) {
    ids.forEach { Shelves.remove(context, it) }
  }

  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      PIN -> {
        val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1)
        val json = intent.getStringExtra("snapshot") ?: return
        if (id in Shelves.ids(context)) Shelves.bind(context, id, JSONObject(json))
      }
      PAGE -> {
        val parts = intent.data?.pathSegments ?: return
        val id = parts.firstOrNull()?.toIntOrNull() ?: return
        val position = parts.last().toIntOrNull() ?: return
        if (id in Shelves.ids(context) && position in 0 until (Shelves.config(context, id)?.optInt("count") ?: 0)) {
          val update = RemoteViews(context.packageName, R.layout.hw_shelf)
          update.setScrollPosition(R.id.hw_rows, position)
          AppWidgetManager.getInstance(context).partiallyUpdateAppWidget(id, update)
        }
      }
      else -> super.onReceive(context, intent)
    }
  }
}

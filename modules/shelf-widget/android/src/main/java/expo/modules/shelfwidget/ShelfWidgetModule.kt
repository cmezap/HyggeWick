package expo.modules.shelfwidget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Picture
import android.os.Build
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.min
import kotlin.math.sqrt

class ShelfSnapshot(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  fun capture(): Bitmap {
    check(width > 0 && height > 0)
    // Stay well below the launcher's bitmap budget even on low-resolution phones.
    val metrics = resources.displayMetrics
    val pixels = min(960000.0, metrics.widthPixels.toDouble() * metrics.heightPixels * .7)
    val scale = min(1.0, sqrt(pixels / width / height)).toFloat()
    val w = (width * scale).toInt().coerceAtLeast(1)
    val h = (height * scale).toInt().coerceAtLeast(1)
    if (Build.VERSION.SDK_INT >= 28) {
      // Expo Image can supply hardware-backed covers. Record before rasterizing.
      val picture = Picture()
      val canvas = picture.beginRecording(w, h)
      canvas.scale(scale, scale)
      draw(canvas)
      picture.endRecording()
      return Bitmap.createBitmap(picture)
    }
    val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.scale(scale, scale)
    draw(canvas)
    return bitmap
  }
}

class ShelfWidgetModule : Module() {
  private val writer = Executors.newSingleThreadExecutor()
  private val context get() = requireNotNull(appContext.reactContext).applicationContext

  override fun definition() = ModuleDefinition {
    Name("HyggeShelf")
    OnDestroy { writer.shutdown() }

    AsyncFunction("widgets") {
      val c = context
      val widgets = Shelves.ids(c).map { id ->
        (Shelves.config(c, id) ?: JSONObject()).put("id", id).toString()
      }
      // Unconfirmed pin requests have no deletion callback.
      val used = widgets.map { JSONObject(it).optString("token") }.toSet()
      File(c.noBackupFilesDir, "shelves").listFiles()?.forEach { dir ->
        if (dir.name !in used && System.currentTimeMillis() - dir.lastModified() > 86400000L) {
          dir.deleteRecursively()
        }
      }
      widgets
    }

    AsyncFunction("publish") { id: Int, json: String ->
      Shelves.publish(context, id, JSONObject(json))
    }

    View(ShelfSnapshot::class) {
      AsyncFunction("save") { view: ShelfSnapshot, token: String, page: Int, promise: Promise ->
        val bitmap = view.capture()
        val dir = Shelves.directory(view.context, token)
        writer.execute {
          try {
            dir.mkdirs()
            File(dir, "$page.png").outputStream().use {
              check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
            }
            promise.resolve(null)
          } catch (error: Exception) {
            promise.reject("SHELF_WRITE", "No se pudo guardar el estante", error)
          } finally {
            bitmap.recycle()
          }
        }
      }
    }
  }
}

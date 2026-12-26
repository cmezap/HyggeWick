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

  fun show(c: Context, id: Int, step: Int = 0) {
    val data = config(c, id)
    val count = data?.optInt("count", 0) ?: 0
    val page = if (count > 0) (prefs(c).getInt("page$id", 0) + step + count) % count else 0
    prefs(c).edit().putInt("page$id", page).apply()
    val views = RemoteViews(c.packageName, R.layout.hw_shelf)
    val choose = open(c, id, "library?widget=$id")
    views.setOnClickPendingIntent(R.id.hw_change, choose)
    val file = if (data != null && count > 0) File(directory(c, data.getString("token")), "$page.png") else null
    val bitmap = file?.let { BitmapFactory.decodeFile(it.path) }
    views.setOnClickPendingIntent(R.id.hw_body, if (bitmap == null) choose else open(c, id, "library"))
    // Launchers can reapply RemoteViews to the existing hierarchy.
    views.setViewVisibility(R.id.hw_prompt, if (bitmap == null) View.VISIBLE else View.GONE)
    views.setViewVisibility(R.id.hw_shelf_image, if (bitmap == null) View.GONE else View.VISIBLE)
    views.setViewVisibility(R.id.hw_previous, if (count > 1) View.VISIBLE else View.GONE)
    views.setViewVisibility(R.id.hw_next, if (count > 1) View.VISIBLE else View.GONE)
    if (bitmap != null && data != null) {
      views.setImageViewBitmap(R.id.hw_shelf_image, bitmap)
      views.setContentDescription(R.id.hw_shelf_image, data.getString("name") + " · ${page + 1} de $count")
      val book = data.optString("book")
      views.setTextViewText(R.id.hw_read, data.optString("label", "Biblioteca"))
      views.setOnClickPendingIntent(R.id.hw_read, open(c, id,
        if (book.isEmpty()) "library" else "reader?bookId=" + Uri.encode(book)))
      if (count > 1) for (delta in listOf(-1, 1)) {
        val button = if (delta < 0) R.id.hw_previous else R.id.hw_next
        val click = Intent(c, ShelfProvider::class.java).setAction(PAGE)
          .setData(Uri.parse("hwshelf://page/$id/$delta"))
        views.setOnClickPendingIntent(button, PendingIntent.getBroadcast(c, id, click, PendingIntent.FLAG_IMMUTABLE))
      }
    } else {
      views.setTextViewText(R.id.hw_read, "Biblioteca")
      if (data != null) views.setTextViewText(R.id.hw_prompt, data.getString("name") + "\nSin libros · Elegir otro estante")
      views.setOnClickPendingIntent(R.id.hw_read, open(c, id, "library"))
    }
    AppWidgetManager.getInstance(c).updateAppWidget(id, views)
  }
}

class ShelfProvider : AppWidgetProvider() {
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
        if (id in Shelves.ids(context)) Shelves.show(context, id, parts.last().toInt())
      }
      else -> super.onReceive(context, intent)
    }
  }
}

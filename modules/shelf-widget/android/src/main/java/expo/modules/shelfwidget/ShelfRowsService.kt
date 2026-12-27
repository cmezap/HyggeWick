package expo.modules.shelfwidget

import android.content.Intent
import android.graphics.BitmapFactory
import android.os.Build
import android.util.TypedValue
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import java.io.File

// Decode only the rows requested by the launcher, even for very large libraries.
class ShelfRowsService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory {
    val id = intent.getIntExtra("id", -1)
    val height = intent.getIntExtra("height", 120)
    val context = applicationContext
    return object : RemoteViewsFactory {
      private var data = Shelves.config(context, id)
      override fun onCreate() {}
      override fun onDestroy() {}
      override fun onDataSetChanged() { data = Shelves.config(context, id) }
      override fun getCount() = data?.optInt("count", 0) ?: 0
      override fun getViewTypeCount() = 1
      override fun getItemId(position: Int) = position.toLong()
      override fun hasStableIds() = true
      override fun getLoadingView(): RemoteViews? = null
      override fun getViewAt(position: Int): RemoteViews? {
        val snapshot = data ?: return null
        if (position !in 0 until getCount()) return null
        val dir = Shelves.directory(context, snapshot.getString("token"))
        val bitmap = BitmapFactory.decodeFile(File(dir, "$position.png").path) ?: return null
        return RemoteViews(context.packageName, R.layout.hw_row).apply {
          val image = R.id.hw_shelf_image
          setImageViewBitmap(image, bitmap)
          if (Build.VERSION.SDK_INT >= 31) {
            setViewLayoutHeight(image, height.toFloat(), TypedValue.COMPLEX_UNIT_DIP)
          } else {
            setInt(image, "setMaxHeight", (height * resources.displayMetrics.density).toInt())
          }
          setContentDescription(image, snapshot.optString("name") + " · Repisa " + (position + 1) + " de " + getCount())
          setOnClickFillInIntent(image, Intent().putExtra("row", position))
        }
      }
    }
  }
}

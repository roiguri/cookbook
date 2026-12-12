const fs = require('node:fs');
const path = require('node:path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

const LIGHT_COLORS_XML = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="widget_surface">#FAF7F2</color>
  <color name="widget_pill_bg">#FFFFFF</color>
  <color name="widget_tile_bg">#F2E8CF</color>
  <color name="widget_primary">#386641</color>
  <color name="widget_muted">#7C7562</color>
  <color name="widget_stroke">#181F1D18</color>
  <color name="widget_badge_bg">#386641</color>
  <color name="widget_badge_text">#FFFFFF</color>
</resources>
`;

const DARK_COLORS_XML = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="widget_surface">#23211C</color>
  <color name="widget_pill_bg">#2D2A24</color>
  <color name="widget_tile_bg">#302D26</color>
  <color name="widget_primary">#95C47B</color>
  <color name="widget_muted">#ACA493</color>
  <color name="widget_stroke">#1AFFFFFF</color>
  <color name="widget_badge_bg">#6A994E</color>
  <color name="widget_badge_text">#FFFFFF</color>
</resources>
`;

const BG_PILL_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_surface" />
  <stroke android:width="1dp" android:color="@color/widget_stroke" />
  <corners android:radius="999dp" />
</shape>
`;

const BG_CARD_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_surface" />
  <stroke android:width="1dp" android:color="@color/widget_stroke" />
  <corners android:radius="26dp" />
</shape>
`;

const BG_SEARCH_INNER_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_pill_bg" />
  <stroke android:width="1dp" android:color="@color/widget_stroke" />
  <corners android:radius="999dp" />
</shape>
`;

const BG_TILE_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_tile_bg" />
  <corners android:radius="16dp" />
</shape>
`;

const BG_BADGE_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_badge_bg" />
  <corners android:radius="999dp" />
</shape>
`;

const IC_PLUS_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="@android:color/transparent"
    android:strokeColor="@color/widget_primary"
    android:strokeWidth="2.1"
    android:strokeLineCap="round"
    android:strokeLineJoin="round"
    android:pathData="M12,5 L12,19 M5,12 L19,12" />
</vector>
`;

const IC_BOOKMARK_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="@android:color/transparent"
    android:strokeColor="@color/widget_primary"
    android:strokeWidth="1.9"
    android:strokeLineCap="round"
    android:strokeLineJoin="round"
    android:pathData="M19,21 L12,16 L5,21 L5,5 C5,3.9 5.9,3 7,3 L17,3 C18.1,3 19,3.9 19,5 Z" />
</vector>
`;

const IC_MEAL_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="@android:color/transparent"
    android:strokeColor="@color/widget_primary"
    android:strokeWidth="1.9"
    android:strokeLineCap="round"
    android:strokeLineJoin="round"
    android:pathData="M4,3 L4,9 C4,10.7 5.3,12 7,12 L7,21 M7,3 L7,12 M10,3 L10,9 C10,10.7 8.7,12 7,12" />
  <path
    android:fillColor="@android:color/transparent"
    android:strokeColor="@color/widget_primary"
    android:strokeWidth="1.9"
    android:strokeLineCap="round"
    android:strokeLineJoin="round"
    android:pathData="M16,3 L16,21 M16,3 C18.5,3 20,5 20,8 C20,10.5 18.5,12 16,12" />
</vector>
`;

const IC_SHUFFLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="@android:color/transparent"
    android:strokeColor="@color/widget_primary"
    android:strokeWidth="1.9"
    android:strokeLineCap="round"
    android:strokeLineJoin="round"
    android:pathData="M16,3 L21,3 L21,8 M4,20 L21,3 M21,16 L21,21 L16,21 M15,15 L21,21 M4,4 L9,9" />
</vector>
`;

const LAYOUT_SEARCH_BAR_XML = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:layoutDirection="rtl">

  <LinearLayout
    android:id="@+id/widget_search_root"
    android:layout_width="match_parent"
    android:layout_height="52dp"
    android:layout_gravity="center_vertical"
    android:gravity="center_vertical"
    android:orientation="horizontal"
    android:paddingHorizontal="16dp"
    android:background="@drawable/widget_bg_pill">

    <ImageView
      android:id="@+id/widget_search_brand"
      android:layout_width="24dp"
      android:layout_height="24dp"
      android:layout_marginEnd="12dp"
      android:scaleType="fitCenter"
      android:src="@drawable/ic_widget_spoon"
      android:tint="@color/widget_primary"
      android:contentDescription="Cookbook" />

    <TextView
      android:id="@+id/widget_search_placeholder"
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:text="חפשו את המנה הבאה..."
      android:textColor="@color/widget_muted"
      android:textSize="14sp"
      android:maxLines="1"
      android:ellipsize="end"
      android:gravity="start|center_vertical" />

  </LinearLayout>

</FrameLayout>
`;

const LAYOUT_SEARCH_SHORTCUTS_COMPACT_XML = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:layoutDirection="rtl">

  <LinearLayout
    android:id="@+id/widget_shortcuts_root"
    android:layout_width="match_parent"
    android:layout_height="52dp"
    android:layout_gravity="center_vertical"
    android:orientation="horizontal"
    android:gravity="center_vertical"
    android:paddingHorizontal="10dp"
    android:background="@drawable/widget_bg_pill">

    <LinearLayout
      android:id="@+id/btn_widget_search"
      android:layout_width="0dp"
      android:layout_height="match_parent"
      android:layout_weight="1"
      android:orientation="horizontal"
      android:gravity="center_vertical"
      android:paddingHorizontal="6dp">

      <ImageView
        android:layout_width="22dp"
        android:layout_height="22dp"
        android:layout_marginEnd="8dp"
        android:scaleType="fitCenter"
        android:src="@drawable/ic_widget_spoon"
        android:tint="@color/widget_primary"
        android:contentDescription="Cookbook" />

      <TextView
        android:layout_width="0dp"
        android:layout_height="wrap_content"
        android:layout_weight="1"
        android:text="חיפוש..."
        android:textColor="@color/widget_muted"
        android:textSize="13.5sp"
        android:maxLines="1"
        android:ellipsize="end"
        android:gravity="start|center_vertical" />
    </LinearLayout>

    <FrameLayout
      android:id="@+id/btn_widget_new"
      android:layout_width="36dp"
      android:layout_height="36dp"
      android:layout_marginStart="6dp"
      android:background="@drawable/widget_bg_tile"
      android:contentDescription="מתכון חדש">

      <ImageView
        android:layout_width="19dp"
        android:layout_height="19dp"
        android:layout_gravity="center"
        android:src="@drawable/ic_widget_plus"
        android:contentDescription="מתכון חדש" />
    </FrameLayout>

    <FrameLayout
      android:id="@+id/btn_widget_library"
      android:layout_width="36dp"
      android:layout_height="36dp"
      android:layout_marginStart="6dp"
      android:background="@drawable/widget_bg_tile"
      android:contentDescription="הספרייה שלי">

      <ImageView
        android:layout_width="18dp"
        android:layout_height="18dp"
        android:layout_gravity="center"
        android:src="@drawable/ic_widget_bookmark"
        android:contentDescription="הספרייה שלי" />

      <TextView
        android:id="@+id/txt_widget_library_badge"
        android:layout_width="wrap_content"
        android:layout_height="14dp"
        android:minWidth="14dp"
        android:paddingHorizontal="3dp"
        android:layout_gravity="top|end"
        android:layout_marginTop="2dp"
        android:layout_marginEnd="2dp"
        android:gravity="center"
        android:background="@drawable/widget_bg_badge"
        android:textColor="@color/widget_badge_text"
        android:textSize="9sp"
        android:textStyle="bold"
        android:visibility="gone" />
    </FrameLayout>

    <FrameLayout
      android:id="@+id/btn_widget_meal"
      android:layout_width="36dp"
      android:layout_height="36dp"
      android:layout_marginStart="6dp"
      android:background="@drawable/widget_bg_tile"
      android:contentDescription="הארוחה שלי">

      <ImageView
        android:layout_width="18dp"
        android:layout_height="18dp"
        android:layout_gravity="center"
        android:src="@drawable/ic_widget_meal"
        android:contentDescription="הארוחה שלי" />
    </FrameLayout>

    <FrameLayout
      android:id="@+id/btn_widget_random"
      android:layout_width="36dp"
      android:layout_height="36dp"
      android:layout_marginStart="6dp"
      android:background="@drawable/widget_bg_tile"
      android:contentDescription="הפתיעו אותי">

      <ImageView
        android:layout_width="18dp"
        android:layout_height="18dp"
        android:layout_gravity="center"
        android:src="@drawable/ic_widget_shuffle"
        android:contentDescription="הפתיעו אותי" />
    </FrameLayout>

  </LinearLayout>

</FrameLayout>
`;

const LAYOUT_SEARCH_SHORTCUTS_XML = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:layoutDirection="rtl">

  <LinearLayout
    android:id="@+id/widget_shortcuts_root"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:layout_gravity="center_vertical"
    android:orientation="vertical"
    android:padding="12dp"
    android:background="@drawable/widget_bg_card">

    <LinearLayout
      android:id="@+id/btn_widget_search"
      android:layout_width="match_parent"
      android:layout_height="44dp"
      android:orientation="horizontal"
      android:gravity="center_vertical"
      android:paddingHorizontal="14dp"
      android:background="@drawable/widget_bg_search_inner">

      <ImageView
        android:layout_width="22dp"
        android:layout_height="22dp"
        android:layout_marginEnd="10dp"
        android:scaleType="fitCenter"
        android:src="@drawable/ic_widget_spoon"
        android:tint="@color/widget_primary"
        android:contentDescription="Cookbook" />

      <TextView
        android:layout_width="0dp"
        android:layout_height="wrap_content"
        android:layout_weight="1"
        android:text="חפשו את המנה הבאה..."
        android:textColor="@color/widget_muted"
        android:textSize="14sp"
        android:maxLines="1"
        android:ellipsize="end"
        android:gravity="start|center_vertical" />

    </LinearLayout>

    <LinearLayout
      android:layout_width="match_parent"
      android:layout_height="wrap_content"
      android:layout_marginTop="10dp"
      android:gravity="center"
      android:orientation="horizontal">

      <FrameLayout
        android:id="@+id/btn_widget_new"
        android:layout_width="44dp"
        android:layout_height="44dp"
        android:layout_marginEnd="12dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="מתכון חדש">

        <ImageView
          android:layout_width="21dp"
          android:layout_height="21dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_plus"
          android:contentDescription="מתכון חדש" />
      </FrameLayout>

      <FrameLayout
        android:id="@+id/btn_widget_library"
        android:layout_width="44dp"
        android:layout_height="44dp"
        android:layout_marginEnd="12dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="הספרייה שלי">

        <ImageView
          android:layout_width="20dp"
          android:layout_height="20dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_bookmark"
          android:contentDescription="הספרייה שלי" />

        <TextView
          android:id="@+id/txt_widget_library_badge"
          android:layout_width="wrap_content"
          android:layout_height="16dp"
          android:minWidth="16dp"
          android:paddingHorizontal="4dp"
          android:layout_gravity="top|end"
          android:layout_marginTop="3dp"
          android:layout_marginEnd="3dp"
          android:gravity="center"
          android:background="@drawable/widget_bg_badge"
          android:textColor="@color/widget_badge_text"
          android:textSize="10sp"
          android:textStyle="bold"
          android:visibility="gone" />
      </FrameLayout>

      <FrameLayout
        android:id="@+id/btn_widget_meal"
        android:layout_width="44dp"
        android:layout_height="44dp"
        android:layout_marginEnd="12dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="הארוחה שלי">

        <ImageView
          android:layout_width="20dp"
          android:layout_height="20dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_meal"
          android:contentDescription="הארוחה שלי" />
      </FrameLayout>

      <FrameLayout
        android:id="@+id/btn_widget_random"
        android:layout_width="44dp"
        android:layout_height="44dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="הפתיעו אותי">

        <ImageView
          android:layout_width="20dp"
          android:layout_height="20dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_shuffle"
          android:contentDescription="הפתיעו אותי" />
      </FrameLayout>

    </LinearLayout>

  </LinearLayout>

</FrameLayout>
`;

const SEARCH_WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="250dp"
  android:minHeight="40dp"
  android:targetCellWidth="4"
  android:targetCellHeight="1"
  android:updatePeriodMillis="0"
  android:initialLayout="@layout/widget_search_bar"
  android:previewLayout="@layout/widget_search_bar"
  android:resizeMode="horizontal"
  android:widgetCategory="home_screen" />
`;

const SHORTCUTS_WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="250dp"
  android:minHeight="40dp"
  android:minResizeHeight="40dp"
  android:targetCellWidth="4"
  android:targetCellHeight="1"
  android:updatePeriodMillis="0"
  android:initialLayout="@layout/widget_search_shortcuts_compact"
  android:previewLayout="@layout/widget_search_shortcuts_compact"
  android:resizeMode="horizontal|vertical"
  android:widgetCategory="home_screen" />
`;

function widgetPrefsKotlin(pkg, scheme) {
  return `package ${pkg}

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build

object WidgetPrefs {
  const val PREFS_NAME = "cookbook_widgets"
  const val KEY_READY_IMPORT_COUNT = "ready_import_count"
  const val APP_SCHEME = "${scheme}"

  fun getReadyImportCount(context: Context): Int {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    return prefs.getInt(KEY_READY_IMPORT_COUNT, 0).coerceAtLeast(0)
  }

  fun setReadyImportCount(context: Context, count: Int) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit().putInt(KEY_READY_IMPORT_COUNT, count.coerceAtLeast(0)).apply()
  }

  fun deepLinkPendingIntent(context: Context, pathWithQuery: String, requestCode: Int): PendingIntent {
    val normalized = if (pathWithQuery.startsWith("/")) pathWithQuery else "/$pathWithQuery"
    val uri = Uri.parse("$APP_SCHEME://$normalized")
    val intent = Intent(Intent.ACTION_VIEW, uri).apply {
      setPackage(context.packageName)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    } else {
      PendingIntent.FLAG_UPDATE_CURRENT
    }
    return PendingIntent.getActivity(context, requestCode, intent, flags)
  }
}
`;
}

function searchWidgetProviderKotlin(pkg) {
  return `package ${pkg}

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.widget.RemoteViews

class SearchWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    for (widgetId in appWidgetIds) {
      updateWidget(context, appWidgetManager, widgetId)
    }
  }

  companion object {
    fun updateWidget(
      context: Context,
      appWidgetManager: AppWidgetManager,
      appWidgetId: Int
    ) {
      val views = RemoteViews(context.packageName, R.layout.widget_search_bar)
      views.setOnClickPendingIntent(
        R.id.widget_search_root,
        WidgetPrefs.deepLinkPendingIntent(context, "/categories?focusSearch=1", 41001)
      )
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}
`;
}

function shortcutsWidgetProviderKotlin(pkg) {
  return `package ${pkg}

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews

class ShortcutsWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    for (widgetId in appWidgetIds) {
      updateWidget(context, appWidgetManager, widgetId)
    }
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: Bundle
  ) {
    super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
    updateWidget(context, appWidgetManager, appWidgetId)
  }

  companion object {
    fun refreshAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val component = ComponentName(context, ShortcutsWidgetProvider::class.java)
      val ids = manager.getAppWidgetIds(component)
      for (id in ids) {
        updateWidget(context, manager, id)
      }
    }

    fun updateWidget(
      context: Context,
      appWidgetManager: AppWidgetManager,
      appWidgetId: Int
    ) {
      val options = appWidgetManager.getAppWidgetOptions(appWidgetId)
      val minHeightDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 60)
      val useCompact = minHeightDp < 105
      val layoutId = if (useCompact) {
        R.layout.widget_search_shortcuts_compact
      } else {
        R.layout.widget_search_shortcuts
      }

      val views = RemoteViews(context.packageName, layoutId)

      views.setOnClickPendingIntent(
        R.id.btn_widget_search,
        WidgetPrefs.deepLinkPendingIntent(context, "/categories?focusSearch=1", 42001)
      )
      views.setOnClickPendingIntent(
        R.id.btn_widget_new,
        WidgetPrefs.deepLinkPendingIntent(context, "/propose-recipe", 42003)
      )
      views.setOnClickPendingIntent(
        R.id.btn_widget_library,
        WidgetPrefs.deepLinkPendingIntent(context, "/my-recipes", 42004)
      )
      views.setOnClickPendingIntent(
        R.id.btn_widget_meal,
        WidgetPrefs.deepLinkPendingIntent(context, "/my-meal", 42005)
      )
      views.setOnClickPendingIntent(
        R.id.btn_widget_random,
        WidgetPrefs.deepLinkPendingIntent(context, "/random-recipe", 42006)
      )

      val readyCount = WidgetPrefs.getReadyImportCount(context)
      if (readyCount > 0) {
        views.setViewVisibility(R.id.txt_widget_library_badge, View.VISIBLE)
        val label = if (readyCount > 9) "9+" else readyCount.toString()
        views.setTextViewText(R.id.txt_widget_library_badge, label)
      } else {
        views.setViewVisibility(R.id.txt_widget_library_badge, View.GONE)
      }

      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}
`;
}

function widgetBridgeModuleKotlin(pkg) {
  return `package ${pkg}

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Build
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class WidgetBridgeModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "WidgetBridge"

  @ReactMethod
  fun setReadyImportCount(count: Int) {
    WidgetPrefs.setReadyImportCount(reactApplicationContext, count)
    ShortcutsWidgetProvider.refreshAll(reactApplicationContext)
  }

  @ReactMethod
  fun requestPinWidget(widgetKey: String, promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      promise.resolve(false)
      return
    }
    try {
      val manager = AppWidgetManager.getInstance(reactApplicationContext)
      if (!manager.isRequestPinAppWidgetSupported) {
        promise.resolve(false)
        return
      }
      val cls = when (widgetKey) {
        "search" -> SearchWidgetProvider::class.java
        "shortcuts" -> ShortcutsWidgetProvider::class.java
        else -> ShortcutsWidgetProvider::class.java
      }
      val provider = ComponentName(reactApplicationContext, cls)
      val requested = manager.requestPinAppWidget(provider, null, null)
      promise.resolve(requested)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }
}
`;
}

function widgetBridgePackageKotlin(pkg) {
  return `package ${pkg}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class WidgetBridgePackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(WidgetBridgeModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
`;
}

function writeFileEnsureDir(filePath, contents) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents, 'utf8');
}

function withAndroidWidgets(config) {
  // 1. Register both AppWidgetProvider receivers in AndroidManifest.xml
  let updated = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (!app) return mod;

    app.receiver = app.receiver || [];
    const widgetReceivers = [
      {
        name: '.SearchWidgetProvider',
        label: 'חיפוש מהיר',
        resource: '@xml/widget_search_bar_info',
      },
      {
        name: '.ShortcutsWidgetProvider',
        label: 'חיפוש וקיצורי דרך',
        resource: '@xml/widget_search_shortcuts_info',
      },
    ];

    for (const w of widgetReceivers) {
      app.receiver = app.receiver.filter((r) => r.$?.['android:name'] !== w.name);
      app.receiver.push({
        $: {
          'android:name': w.name,
          'android:label': w.label,
          'android:exported': 'false',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }],
          },
        ],
        'meta-data': [
          {
            $: {
              'android:name': 'android.appwidget.provider',
              'android:resource': w.resource,
            },
          },
        ],
      });
    }

    return mod;
  });

  // 2. Write XML resources, drawables, and Kotlin files
  updated = withDangerousMod(updated, [
    'android',
    async (mod) => {
      const pkg = mod.android?.package || 'com.roiguri.cookbook.e2e';
      const scheme = typeof mod.scheme === 'string' ? mod.scheme : 'cookbook-e2e';
      const androidRoot = mod.modRequest.platformProjectRoot;
      const resDir = path.join(androidRoot, 'app/src/main/res');
      const pkgDir = path.join(androidRoot, 'app/src/main/java', ...pkg.split('.'));

      // Copy monochrome notification icon (wooden spoon & fork) for widget search bar
      const spoonSrc = path.join(mod.modRequest.projectRoot, 'assets/notification-icon.png');
      const spoonDst = path.join(resDir, 'drawable-xxhdpi/ic_widget_spoon.png');
      if (fs.existsSync(spoonSrc)) {
        fs.mkdirSync(path.dirname(spoonDst), { recursive: true });
        fs.copyFileSync(spoonSrc, spoonDst);
      }

      // Colors (light + night)
      writeFileEnsureDir(path.join(resDir, 'values/widget_colors.xml'), LIGHT_COLORS_XML);
      writeFileEnsureDir(path.join(resDir, 'values-night/widget_colors.xml'), DARK_COLORS_XML);

      // Drawables (shapes + vector icons)
      writeFileEnsureDir(path.join(resDir, 'drawable/widget_bg_pill.xml'), BG_PILL_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/widget_bg_card.xml'), BG_CARD_XML);
      writeFileEnsureDir(
        path.join(resDir, 'drawable/widget_bg_search_inner.xml'),
        BG_SEARCH_INNER_XML,
      );
      writeFileEnsureDir(path.join(resDir, 'drawable/widget_bg_tile.xml'), BG_TILE_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/widget_bg_badge.xml'), BG_BADGE_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_plus.xml'), IC_PLUS_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_bookmark.xml'), IC_BOOKMARK_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_meal.xml'), IC_MEAL_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_shuffle.xml'), IC_SHUFFLE_XML);

      // Layouts
      writeFileEnsureDir(path.join(resDir, 'layout/widget_search_bar.xml'), LAYOUT_SEARCH_BAR_XML);
      writeFileEnsureDir(
        path.join(resDir, 'layout/widget_search_shortcuts_compact.xml'),
        LAYOUT_SEARCH_SHORTCUTS_COMPACT_XML,
      );
      writeFileEnsureDir(
        path.join(resDir, 'layout/widget_search_shortcuts.xml'),
        LAYOUT_SEARCH_SHORTCUTS_XML,
      );

      // AppWidgetProvider XML descriptors
      writeFileEnsureDir(
        path.join(resDir, 'xml/widget_search_bar_info.xml'),
        SEARCH_WIDGET_INFO_XML,
      );
      writeFileEnsureDir(
        path.join(resDir, 'xml/widget_search_shortcuts_info.xml'),
        SHORTCUTS_WIDGET_INFO_XML,
      );

      // Kotlin sources
      writeFileEnsureDir(path.join(pkgDir, 'WidgetPrefs.kt'), widgetPrefsKotlin(pkg, scheme));
      writeFileEnsureDir(
        path.join(pkgDir, 'SearchWidgetProvider.kt'),
        searchWidgetProviderKotlin(pkg),
      );
      writeFileEnsureDir(
        path.join(pkgDir, 'ShortcutsWidgetProvider.kt'),
        shortcutsWidgetProviderKotlin(pkg),
      );
      writeFileEnsureDir(path.join(pkgDir, 'WidgetBridgeModule.kt'), widgetBridgeModuleKotlin(pkg));
      writeFileEnsureDir(
        path.join(pkgDir, 'WidgetBridgePackage.kt'),
        widgetBridgePackageKotlin(pkg),
      );

      return mod;
    },
  ]);

  // 3. Register WidgetBridgePackage() in MainApplication.kt
  updated = withMainApplication(updated, (mod) => {
    let contents = mod.modResults.contents;
    if (!contents.includes('WidgetBridgePackage()')) {
      contents = contents.replace(
        'return packages',
        'packages.add(WidgetBridgePackage())\n            return packages',
      );
    }
    mod.modResults.contents = contents;
    return mod;
  });

  return updated;
}

module.exports = { withAndroidWidgets };

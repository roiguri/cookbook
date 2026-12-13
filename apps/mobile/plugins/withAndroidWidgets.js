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
  <color name="widget_text">#1F1D18</color>
  <color name="widget_muted">#7C7562</color>
  <color name="widget_stroke">#181F1D18</color>
  <color name="widget_badge_bg">#386641</color>
  <color name="widget_badge_text">#FFFFFF</color>
  <color name="widget_photo_placeholder">#E6DEC8</color>
</resources>
`;

const DARK_COLORS_XML = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="widget_surface">#23211C</color>
  <color name="widget_pill_bg">#2D2A24</color>
  <color name="widget_tile_bg">#302D26</color>
  <color name="widget_primary">#95C47B</color>
  <color name="widget_text">#F5F1E8</color>
  <color name="widget_muted">#ACA493</color>
  <color name="widget_stroke">#1AFFFFFF</color>
  <color name="widget_badge_bg">#6A994E</color>
  <color name="widget_badge_text">#FFFFFF</color>
  <color name="widget_photo_placeholder">#36322A</color>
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
  <corners android:radius="24dp" />
</shape>
`;

const BG_SEARCH_INNER_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_pill_bg" />
  <stroke android:width="1dp" android:color="@color/widget_stroke" />
  <corners android:radius="999dp" />
</shape>
`;

const BG_ROW_CARD_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_pill_bg" />
  <stroke android:width="1dp" android:color="@color/widget_stroke" />
  <corners android:radius="14dp" />
</shape>
`;

const BG_TILE_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_tile_bg" />
  <corners android:radius="14dp" />
</shape>
`;

const BG_CIRCLE_TILE_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="oval">
  <solid android:color="@color/widget_tile_bg" />
</shape>
`;

const BG_BADGE_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_badge_bg" />
  <corners android:radius="999dp" />
</shape>
`;

const BG_PHOTO_PLACEHOLDER_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_photo_placeholder" />
  <corners android:radius="16dp" />
</shape>
`;

const BG_PHOTO_SCRIM_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <gradient
    android:angle="90"
    android:startColor="#CC14120E"
    android:centerColor="#4414120E"
    android:endColor="#0014120E" />
  <corners android:radius="16dp" />
</shape>
`;

const BG_CATEGORY_CHIP_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="#9914120E" />
  <corners android:radius="999dp" />
</shape>
`;

const BG_DAILY_CARD_PLACEHOLDER_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/widget_photo_placeholder" />
  <corners android:radius="24dp" />
</shape>
`;

const BG_DAILY_SCRIM_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <gradient
    android:angle="90"
    android:startColor="#D914120E"
    android:centerColor="#4D14120E"
    android:endColor="#3314120E" />
  <corners android:radius="24dp" />
</shape>
`;

const BG_DAILY_SHUFFLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="oval">
  <solid android:color="#8814120E" />
</shape>
`;

const IC_REFRESH_WHITE_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="@android:color/transparent"
    android:strokeColor="#FFFFFF"
    android:strokeWidth="2.1"
    android:strokeLineCap="round"
    android:strokeLineJoin="round"
    android:pathData="M21,12 C21,17 17,21 12,21 C7,21 3,17 3,12 C3,7 7,3 12,3 C14.5,3 16.7,4 18.4,5.6 M21,3 L21,9 L15,9" />
</vector>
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

const IC_HOME_XML = `<?xml version="1.0" encoding="utf-8"?>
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
    android:pathData="M3,10.5 L12,3 L21,10.5 M5,9.5 L5,20 C5,20.6 5.4,21 6,21 L18,21 C18.6,21 19,20.6 19,20 L19,9.5 M9.5,21 L9.5,14.5 C9.5,13.9 9.9,13.5 10.5,13.5 L13.5,13.5 C14.1,13.5 14.5,13.9 14.5,14.5 L14.5,21" />
</vector>
`;

const IC_HEART_XML = `<?xml version="1.0" encoding="utf-8"?>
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
    android:pathData="M20.8,4.6 C18.7,2.5 15.2,2.5 13.1,4.6 L12,5.7 L10.9,4.6 C8.8,2.5 5.3,2.5 3.2,4.6 C1.1,6.7 1.1,10.2 3.2,12.3 L12,21.1 L20.8,12.3 C22.9,10.2 22.9,6.7 20.8,4.6 Z" />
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

const IC_DICE_XML = `<?xml version="1.0" encoding="utf-8"?>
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
    android:pathData="M5,3 L19,3 C20.1,3 21,3.9 21,5 L21,19 C21,20.1 20.1,21 19,21 L5,21 C3.9,21 3,20.1 3,19 L3,5 C3,3.9 3.9,3 5,3 Z" />
  <path
    android:fillColor="@color/widget_primary"
    android:pathData="M8.5,8.5 m-1.3,0 a1.3,1.3 0 1,0 2.6,0 a1.3,1.3 0 1,0 -2.6,0" />
  <path
    android:fillColor="@color/widget_primary"
    android:pathData="M15.5,8.5 m-1.3,0 a1.3,1.3 0 1,0 2.6,0 a1.3,1.3 0 1,0 -2.6,0" />
  <path
    android:fillColor="@color/widget_primary"
    android:pathData="M12,12 m-1.3,0 a1.3,1.3 0 1,0 2.6,0 a1.3,1.3 0 1,0 -2.6,0" />
  <path
    android:fillColor="@color/widget_primary"
    android:pathData="M8.5,15.5 m-1.3,0 a1.3,1.3 0 1,0 2.6,0 a1.3,1.3 0 1,0 -2.6,0" />
  <path
    android:fillColor="@color/widget_primary"
    android:pathData="M15.5,15.5 m-1.3,0 a1.3,1.3 0 1,0 2.6,0 a1.3,1.3 0 1,0 -2.6,0" />
</vector>
`;

const IC_EDIT_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="@android:color/transparent"
    android:strokeColor="@color/widget_primary"
    android:strokeWidth="2"
    android:strokeLineCap="round"
    android:strokeLineJoin="round"
    android:pathData="M12,20 L21,20 M16.5,3.5 C17.3,2.7 18.7,2.7 19.5,3.5 C20.3,4.3 20.3,5.7 19.5,6.5 L7,19 L3,20 L4,16 Z" />
</vector>
`;

const IC_REFRESH_XML = `<?xml version="1.0" encoding="utf-8"?>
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
    android:pathData="M21,12 C21,17 17,21 12,21 C7,21 3,17 3,12 C3,7 7,3 12,3 C14.5,3 16.7,4 18.4,5.6 M21,3 L21,9 L15,9" />
</vector>
`;

const IC_CLOCK_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="@android:color/transparent"
    android:strokeColor="@color/widget_muted"
    android:strokeWidth="2"
    android:strokeLineCap="round"
    android:strokeLineJoin="round"
    android:pathData="M12,3 C17,3 21,7 21,12 C21,17 17,21 12,21 C7,21 3,17 3,12 C3,7 7,3 12,3 Z M12,7 L12,12 L15,14" />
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
    android:layout_height="wrap_content"
    android:layout_gravity="center_vertical"
    android:orientation="vertical"
    android:paddingHorizontal="10dp"
    android:paddingVertical="6dp"
    android:background="@drawable/widget_bg_card">

    <LinearLayout
      android:id="@+id/btn_widget_search"
      android:layout_width="match_parent"
      android:layout_height="34dp"
      android:orientation="horizontal"
      android:gravity="center_vertical"
      android:paddingHorizontal="12dp"
      android:background="@drawable/widget_bg_search_inner">

      <ImageView
        android:layout_width="18dp"
        android:layout_height="18dp"
        android:layout_marginEnd="8dp"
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
        android:textSize="13sp"
        android:maxLines="1"
        android:ellipsize="end"
        android:gravity="start|center_vertical" />

    </LinearLayout>

    <LinearLayout
      android:layout_width="match_parent"
      android:layout_height="wrap_content"
      android:layout_marginTop="6dp"
      android:gravity="center"
      android:orientation="horizontal">

      <FrameLayout
        android:id="@+id/btn_widget_home"
        android:layout_width="34dp"
        android:layout_height="34dp"
        android:layout_marginEnd="6dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="דף הבית">

        <ImageView
          android:layout_width="16dp"
          android:layout_height="16dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_home"
          android:contentDescription="דף הבית" />
      </FrameLayout>

      <FrameLayout
        android:id="@+id/btn_widget_new"
        android:layout_width="34dp"
        android:layout_height="34dp"
        android:layout_marginEnd="6dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="מתכון חדש">

        <ImageView
          android:layout_width="17dp"
          android:layout_height="17dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_plus"
          android:contentDescription="מתכון חדש" />
      </FrameLayout>

      <FrameLayout
        android:id="@+id/btn_widget_library"
        android:layout_width="34dp"
        android:layout_height="34dp"
        android:layout_marginEnd="6dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="הספרייה שלי">

        <ImageView
          android:layout_width="16dp"
          android:layout_height="16dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_heart"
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
        android:layout_width="34dp"
        android:layout_height="34dp"
        android:layout_marginEnd="6dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="הארוחה שלי">

        <ImageView
          android:layout_width="16dp"
          android:layout_height="16dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_meal"
          android:contentDescription="הארוחה שלי" />
      </FrameLayout>

      <FrameLayout
        android:id="@+id/btn_widget_random"
        android:layout_width="34dp"
        android:layout_height="34dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="הפתיעו אותי">

        <ImageView
          android:layout_width="16dp"
          android:layout_height="16dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_dice"
          android:contentDescription="הפתיעו אותי" />
      </FrameLayout>

    </LinearLayout>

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
        android:id="@+id/btn_widget_home"
        android:layout_width="42dp"
        android:layout_height="42dp"
        android:layout_marginEnd="10dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="דף הבית">

        <ImageView
          android:layout_width="19dp"
          android:layout_height="19dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_home"
          android:contentDescription="דף הבית" />
      </FrameLayout>

      <FrameLayout
        android:id="@+id/btn_widget_new"
        android:layout_width="42dp"
        android:layout_height="42dp"
        android:layout_marginEnd="10dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="מתכון חדש">

        <ImageView
          android:layout_width="20dp"
          android:layout_height="20dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_plus"
          android:contentDescription="מתכון חדש" />
      </FrameLayout>

      <FrameLayout
        android:id="@+id/btn_widget_library"
        android:layout_width="42dp"
        android:layout_height="42dp"
        android:layout_marginEnd="10dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="הספרייה שלי">

        <ImageView
          android:layout_width="19dp"
          android:layout_height="19dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_heart"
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
        android:layout_width="42dp"
        android:layout_height="42dp"
        android:layout_marginEnd="10dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="הארוחה שלי">

        <ImageView
          android:layout_width="19dp"
          android:layout_height="19dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_meal"
          android:contentDescription="הארוחה שלי" />
      </FrameLayout>

      <FrameLayout
        android:id="@+id/btn_widget_random"
        android:layout_width="42dp"
        android:layout_height="42dp"
        android:background="@drawable/widget_bg_tile"
        android:contentDescription="הפתיעו אותי">

        <ImageView
          android:layout_width="19dp"
          android:layout_height="19dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_dice"
          android:contentDescription="הפתיעו אותי" />
      </FrameLayout>

    </LinearLayout>

  </LinearLayout>

</FrameLayout>
`;

const LAYOUT_PINNED_EMPTY_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@+id/pinned_empty_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:layoutDirection="rtl"
  android:orientation="vertical"
  android:gravity="center"
  android:padding="14dp"
  android:background="@drawable/widget_bg_card">

  <FrameLayout
    android:layout_width="40dp"
    android:layout_height="40dp"
    android:background="@drawable/widget_bg_circle_tile">

    <ImageView
      android:layout_width="20dp"
      android:layout_height="20dp"
      android:layout_gravity="center"
      android:src="@drawable/ic_widget_plus"
      android:contentDescription="בחר מתכונים" />
  </FrameLayout>

  <TextView
    android:layout_width="wrap_content"
    android:layout_height="wrap_content"
    android:layout_marginTop="8dp"
    android:text="המתכונים שלי"
    android:textColor="@color/widget_text"
    android:textSize="13.5sp"
    android:textStyle="bold" />

  <TextView
    android:layout_width="wrap_content"
    android:layout_height="wrap_content"
    android:layout_marginTop="2dp"
    android:text="לחצו לבחור מתכונים קבועים"
    android:textColor="@color/widget_muted"
    android:textSize="11.5sp"
    android:gravity="center" />

</LinearLayout>
`;

const LAYOUT_PINNED_2X2_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:layoutDirection="rtl"
  android:orientation="vertical"
  android:padding="10dp"
  android:background="@drawable/widget_bg_card">

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:orientation="horizontal"
    android:gravity="center_vertical"
    android:paddingHorizontal="2dp"
    android:paddingBottom="6dp">

    <TextView
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:text="המתכון שלי"
      android:textColor="@color/widget_text"
      android:textSize="12sp"
      android:textStyle="bold"
      android:maxLines="1"
      android:ellipsize="end" />

    <ImageView
      android:id="@+id/btn_pinned_edit"
      android:layout_width="24dp"
      android:layout_height="24dp"
      android:padding="4dp"
      android:src="@drawable/ic_widget_edit"
      android:contentDescription="ערוך בחירה" />
  </LinearLayout>

  <FrameLayout
    android:id="@+id/pinned_slot_0"
    android:layout_width="match_parent"
    android:layout_height="0dp"
    android:layout_weight="1"
    android:clipToOutline="true"
    android:background="@drawable/widget_bg_photo_placeholder">

    <ImageView
      android:id="@+id/pinned_img_0"
      android:layout_width="match_parent"
      android:layout_height="match_parent"
      android:scaleType="centerCrop"
      android:contentDescription="תמונת מתכון" />

    <ImageView
      android:layout_width="match_parent"
      android:layout_height="match_parent"
      android:src="@drawable/widget_bg_photo_scrim"
      android:contentDescription="" />

    <LinearLayout
      android:layout_width="match_parent"
      android:layout_height="wrap_content"
      android:layout_gravity="bottom"
      android:orientation="vertical"
      android:padding="9dp">

      <TextView
        android:id="@+id/pinned_title_0"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="פוקאצ׳ה רוזמרין"
        android:textColor="#FFFFFF"
        android:textSize="12.5sp"
        android:textStyle="bold"
        android:maxLines="2"
        android:ellipsize="end" />

      <TextView
        android:id="@+id/pinned_time_0"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="45 דק׳"
        android:textColor="#E6FFFFFF"
        android:textSize="10.5sp"
        android:maxLines="1" />
    </LinearLayout>
  </FrameLayout>

</LinearLayout>
`;

function pinnedPhotoCardXml(index, marginEnd) {
  const marginAttr = marginEnd ? `\n        android:layout_marginEnd="7dp"` : '';
  return `      <FrameLayout
        android:id="@+id/pinned_slot_${index}"
        android:layout_width="0dp"
        android:layout_height="match_parent"
        android:layout_weight="1"${marginAttr}
        android:clipToOutline="true"
        android:background="@drawable/widget_bg_photo_placeholder">

        <ImageView
          android:id="@+id/pinned_img_${index}"
          android:layout_width="match_parent"
          android:layout_height="match_parent"
          android:scaleType="centerCrop"
          android:contentDescription="מתכון" />

        <ImageView
          android:layout_width="match_parent"
          android:layout_height="match_parent"
          android:src="@drawable/widget_bg_photo_scrim"
          android:contentDescription="" />

        <TextView
          android:id="@+id/pinned_title_${index}"
          android:layout_width="match_parent"
          android:layout_height="wrap_content"
          android:layout_gravity="bottom"
          android:padding="7dp"
          android:textColor="#FFFFFF"
          android:textSize="11.5sp"
          android:textStyle="bold"
          android:maxLines="2"
          android:ellipsize="end" />
      </FrameLayout>`;
}

const LAYOUT_PINNED_4X2_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:layoutDirection="rtl"
  android:orientation="vertical"
  android:padding="11dp"
  android:background="@drawable/widget_bg_card">

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:orientation="horizontal"
    android:gravity="center_vertical"
    android:paddingHorizontal="2dp"
    android:paddingBottom="7dp">

    <TextView
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:text="המתכונים שלי"
      android:textColor="@color/widget_text"
      android:textSize="12.5sp"
      android:textStyle="bold" />

    <ImageView
      android:id="@+id/btn_pinned_edit"
      android:layout_width="24dp"
      android:layout_height="24dp"
      android:padding="4dp"
      android:src="@drawable/ic_widget_edit"
      android:contentDescription="ערוך בחירה" />
  </LinearLayout>

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="0dp"
    android:layout_weight="1"
    android:orientation="horizontal">
${pinnedPhotoCardXml(0, true)}
${pinnedPhotoCardXml(1, true)}
${pinnedPhotoCardXml(2, false)}
  </LinearLayout>

</LinearLayout>
`;

const LAYOUT_PINNED_4X3_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:layoutDirection="rtl"
  android:orientation="vertical"
  android:padding="11dp"
  android:background="@drawable/widget_bg_card">

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:orientation="horizontal"
    android:gravity="center_vertical"
    android:paddingHorizontal="2dp"
    android:paddingBottom="7dp">

    <TextView
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:text="המתכונים שלי"
      android:textColor="@color/widget_text"
      android:textSize="12.5sp"
      android:textStyle="bold" />

    <ImageView
      android:id="@+id/btn_pinned_edit"
      android:layout_width="24dp"
      android:layout_height="24dp"
      android:padding="4dp"
      android:src="@drawable/ic_widget_edit"
      android:contentDescription="ערוך בחירה" />
  </LinearLayout>

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="0dp"
    android:layout_weight="1"
    android:layout_marginBottom="7dp"
    android:orientation="horizontal">
${pinnedPhotoCardXml(0, true)}
${pinnedPhotoCardXml(1, true)}
${pinnedPhotoCardXml(2, false)}
  </LinearLayout>

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="0dp"
    android:layout_weight="1"
    android:orientation="horizontal">
${pinnedPhotoCardXml(3, true)}
${pinnedPhotoCardXml(4, true)}
${pinnedPhotoCardXml(5, false)}
  </LinearLayout>

</LinearLayout>
`;

const LAYOUT_DAILY_RECIPE_XML = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@+id/daily_widget_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:layoutDirection="rtl"
  android:clipToOutline="true"
  android:background="@drawable/widget_bg_daily_placeholder">

  <ImageView
    android:id="@+id/daily_recipe_img"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:scaleType="centerCrop"
    android:contentDescription="תמונת מתכון יומי" />

  <ImageView
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:src="@drawable/widget_bg_daily_scrim"
    android:contentDescription="" />

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="13dp">

    <LinearLayout
      android:layout_width="match_parent"
      android:layout_height="wrap_content"
      android:orientation="horizontal"
      android:gravity="center_vertical">

      <TextView
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:paddingHorizontal="10dp"
        android:paddingVertical="4dp"
        android:background="@drawable/widget_bg_category_chip"
        android:text="מה נבשל היום?"
        android:textColor="#FFFFFF"
        android:textSize="11.5sp"
        android:textStyle="bold"
        android:maxLines="1" />

      <TextView
        android:layout_width="0dp"
        android:layout_height="1dp"
        android:layout_weight="1" />

      <FrameLayout
        android:id="@+id/btn_daily_shuffle"
        android:layout_width="32dp"
        android:layout_height="32dp"
        android:background="@drawable/widget_bg_daily_shuffle"
        android:contentDescription="החלף מתכון">

        <ImageView
          android:layout_width="16dp"
          android:layout_height="16dp"
          android:layout_gravity="center"
          android:src="@drawable/ic_widget_refresh_white"
          android:contentDescription="החלף מתכון" />
      </FrameLayout>
    </LinearLayout>

    <TextView
      android:layout_width="match_parent"
      android:layout_height="0dp"
      android:layout_weight="1" />

    <TextView
      android:id="@+id/daily_recipe_title"
      android:layout_width="match_parent"
      android:layout_height="wrap_content"
      android:text="פתחו את האפליקציה לטעינת מתכונים"
      android:textColor="#FFFFFF"
      android:textSize="17sp"
      android:textStyle="bold"
      android:maxLines="2"
      android:ellipsize="end" />

    <TextView
      android:id="@+id/daily_recipe_meta"
      android:layout_width="match_parent"
      android:layout_height="wrap_content"
      android:layout_marginTop="2dp"
      android:text="מנות עיקריות · 25 דקות · קל"
      android:textColor="#E6FFFFFF"
      android:textSize="12sp"
      android:maxLines="1"
      android:ellipsize="end" />

  </LinearLayout>

</FrameLayout>
`;

const SEARCH_WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="180dp"
  android:minResizeWidth="180dp"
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
  android:minWidth="180dp"
  android:minResizeWidth="180dp"
  android:minHeight="40dp"
  android:minResizeHeight="40dp"
  android:targetCellWidth="3"
  android:targetCellHeight="1"
  android:updatePeriodMillis="0"
  android:initialLayout="@layout/widget_search_shortcuts_compact"
  android:previewLayout="@layout/widget_search_shortcuts_compact"
  android:resizeMode="horizontal|vertical"
  android:widgetCategory="home_screen" />
`;

const PINNED_WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="110dp"
  android:minResizeWidth="110dp"
  android:minHeight="110dp"
  android:minResizeHeight="110dp"
  android:targetCellWidth="4"
  android:targetCellHeight="2"
  android:updatePeriodMillis="0"
  android:initialLayout="@layout/widget_pinned_empty"
  android:previewLayout="@layout/widget_pinned_4x2"
  android:resizeMode="horizontal|vertical"
  android:widgetCategory="home_screen" />
`;

const DAILY_WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="180dp"
  android:minResizeWidth="110dp"
  android:minHeight="110dp"
  android:minResizeHeight="110dp"
  android:targetCellWidth="3"
  android:targetCellHeight="2"
  android:updatePeriodMillis="14400000"
  android:initialLayout="@layout/widget_daily_recipe"
  android:previewLayout="@layout/widget_daily_recipe"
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
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

data class WidgetRecipeItem(
  val id: String,
  val title: String,
  val category: String,
  val timeLabel: String,
  val difficulty: String,
  val imageUrl: String
)

object WidgetPrefs {
  const val PREFS_NAME = "cookbook_widgets"
  const val KEY_READY_IMPORT_COUNT = "ready_import_count"
  const val KEY_DAILY_POOL = "daily_pool_json"
  const val KEY_DAILY_SHUFFLE_OFFSET = "daily_shuffle_offset"
  const val KEY_PINNED_PREFIX = "pinned_recipes_"
  const val APP_SCHEME = "${scheme}"

  fun getReadyImportCount(context: Context): Int {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    return prefs.getInt(KEY_READY_IMPORT_COUNT, 0).coerceAtLeast(0)
  }

  fun setReadyImportCount(context: Context, count: Int) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit().putInt(KEY_READY_IMPORT_COUNT, count.coerceAtLeast(0)).apply()
  }

  fun savePinnedRecipesJson(context: Context, widgetId: Int, json: String) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit().putString("$KEY_PINNED_PREFIX$widgetId", json).apply()
  }

  fun getPinnedRecipesJson(context: Context, widgetId: Int): String {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    return prefs.getString("$KEY_PINNED_PREFIX$widgetId", "[]") ?: "[]"
  }

  fun getPinnedRecipes(context: Context, widgetId: Int): List<WidgetRecipeItem> {
    return parseRecipeList(getPinnedRecipesJson(context, widgetId))
  }

  fun saveDailyPoolJson(context: Context, json: String) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit().putString(KEY_DAILY_POOL, json).apply()
  }

  fun getDailyPool(context: Context): List<WidgetRecipeItem> {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val raw = prefs.getString(KEY_DAILY_POOL, "[]") ?: "[]"
    return parseRecipeList(raw)
  }

  fun getDailyShuffleOffset(context: Context): Int {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    return prefs.getInt(KEY_DAILY_SHUFFLE_OFFSET, 0)
  }

  fun incrementDailyShuffleOffset(context: Context): Int {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val next = prefs.getInt(KEY_DAILY_SHUFFLE_OFFSET, 0) + 1
    prefs.edit().putInt(KEY_DAILY_SHUFFLE_OFFSET, next).apply()
    return next
  }

  fun currentDaySeed(): Int {
    val cal = Calendar.getInstance()
    return cal.get(Calendar.YEAR) * 400 + cal.get(Calendar.DAY_OF_YEAR)
  }

  private fun parseRecipeList(raw: String): List<WidgetRecipeItem> {
    val result = mutableListOf<WidgetRecipeItem>()
    try {
      val arr = JSONArray(raw)
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val id = obj.optString("id", "").trim()
        val title = obj.optString("title", "").trim()
        if (id.isEmpty() || title.isEmpty()) continue
        result.add(
          WidgetRecipeItem(
            id = id,
            title = title,
            category = obj.optString("category", "").trim(),
            timeLabel = obj.optString("timeLabel", "").trim(),
            difficulty = obj.optString("difficulty", "").trim(),
            imageUrl = obj.optString("imageUrl", "").trim()
          )
        )
      }
    } catch (_: Exception) {
      // Ignore malformed JSON
    }
    return result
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

function widgetImageLoaderKotlin(pkg) {
  return `package ${pkg}

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

object WidgetImageLoader {
  private val executor = Executors.newFixedThreadPool(2)
  private val inFlight = ConcurrentHashMap.newKeySet<String>()

  private fun cacheFile(context: Context, url: String): File {
    val dir = File(context.filesDir, "widget_thumbs")
    if (!dir.exists()) dir.mkdirs()
    val digest = MessageDigest.getInstance("SHA-256")
      .digest(url.toByteArray())
      .joinToString("") { "%02x".format(it) }
      .take(24)
    return File(dir, "$digest.jpg")
  }

  fun getRoundedBitmapOrFetch(
    context: Context,
    url: String,
    targetPx: Int,
    radiusPx: Float,
    onLoaded: () -> Unit
  ): Bitmap? {
    if (url.isBlank()) return null
    val file = cacheFile(context, url)
    if (file.exists() && file.length() > 0) {
      return decodeRounded(file, targetPx, radiusPx)
    }
    if (inFlight.add(url)) {
      val appCtx = context.applicationContext
      executor.execute {
        try {
          val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 8000
            readTimeout = 10000
            instanceFollowRedirects = true
          }
          if (conn.responseCode in 200..299) {
            val bytes = conn.inputStream.use { it.readBytes() }
            val tmp = File(file.parentFile, "\${file.name}.tmp")
            FileOutputStream(tmp).use { it.write(bytes) }
            tmp.renameTo(file)
            onLoaded()
          }
          conn.disconnect()
        } catch (_: Exception) {
          // Best-effort offline cache
        } finally {
          inFlight.remove(url)
        }
      }
    }
    return null
  }

  private fun decodeRounded(file: File, targetPx: Int, radiusPx: Float): Bitmap? {
    return try {
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(file.absolutePath, bounds)
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
      var sample = 1
      while (bounds.outWidth / (sample * 2) >= targetPx && bounds.outHeight / (sample * 2) >= targetPx) {
        sample *= 2
      }
      val raw = BitmapFactory.decodeFile(
        file.absolutePath,
        BitmapFactory.Options().apply { inSampleSize = sample }
      ) ?: return null

      // Center-crop to square/target box then apply rounded corners
      val size = minOf(raw.width, raw.height)
      val x = (raw.width - size) / 2
      val y = (raw.height - size) / 2
      val cropped = Bitmap.createBitmap(raw, x, y, size, size)
      val scaled = Bitmap.createScaledBitmap(cropped, targetPx, targetPx, true)
      if (cropped != raw) cropped.recycle()
      raw.recycle()

      if (radiusPx <= 0f) {
        return scaled
      }

      val out = Bitmap.createBitmap(targetPx, targetPx, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(out)
      val paint = Paint(Paint.ANTI_ALIAS_FLAG)
      val rect = Rect(0, 0, targetPx, targetPx)
      val rectF = RectF(rect)
      canvas.drawRoundRect(rectF, radiusPx, radiusPx, paint)
      paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
      canvas.drawBitmap(scaled, rect, rect, paint)
      scaled.recycle()
      out
    } catch (_: Exception) {
      null
    }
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
      val minWidthDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
      val useCompact = minHeightDp < 105 || minWidthDp < 245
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
        R.id.btn_widget_home,
        WidgetPrefs.deepLinkPendingIntent(context, "/home", 42002)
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

function pinnedRecipesWidgetProviderKotlin(pkg) {
  return `package ${pkg}

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews

class PinnedRecipesWidgetProvider : AppWidgetProvider() {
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
    fun refreshWidget(context: Context, widgetId: Int) {
      val manager = AppWidgetManager.getInstance(context)
      if (widgetId > 0) {
        updateWidget(context, manager, widgetId)
      } else {
        val component = ComponentName(context, PinnedRecipesWidgetProvider::class.java)
        for (id in manager.getAppWidgetIds(component)) {
          updateWidget(context, manager, id)
        }
      }
    }

    fun updateWidget(
      context: Context,
      appWidgetManager: AppWidgetManager,
      appWidgetId: Int
    ) {
      val items = WidgetPrefs.getPinnedRecipes(context, appWidgetId)
      if (items.isEmpty()) {
        val emptyViews = RemoteViews(context.packageName, R.layout.widget_pinned_empty)
        emptyViews.setOnClickPendingIntent(
          R.id.pinned_empty_root,
          WidgetPrefs.deepLinkPendingIntent(context, "/widget-config?widgetId=$appWidgetId", 43000 + (appWidgetId % 500))
        )
        appWidgetManager.updateAppWidget(appWidgetId, emptyViews)
        return
      }

      val options = appWidgetManager.getAppWidgetOptions(appWidgetId)
      val minWidthDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
      val minHeightDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 130)

      val mode = when {
        minHeightDp >= 185 -> "4x3"
        minWidthDp < 230 -> "2x2"
        else -> "4x2"
      }

      val layoutId = when (mode) {
        "2x2" -> R.layout.widget_pinned_2x2
        "4x3" -> R.layout.widget_pinned_4x3
        else -> R.layout.widget_pinned_4x2
      }
      val views = RemoteViews(context.packageName, layoutId)

      views.setOnClickPendingIntent(
        R.id.btn_pinned_edit,
        WidgetPrefs.deepLinkPendingIntent(context, "/widget-config?widgetId=$appWidgetId", 43500 + (appWidgetId % 400))
      )

      val slotIds = intArrayOf(
        R.id.pinned_slot_0, R.id.pinned_slot_1, R.id.pinned_slot_2,
        R.id.pinned_slot_3, R.id.pinned_slot_4, R.id.pinned_slot_5
      )
      val imgIds = intArrayOf(
        R.id.pinned_img_0, R.id.pinned_img_1, R.id.pinned_img_2,
        R.id.pinned_img_3, R.id.pinned_img_4, R.id.pinned_img_5
      )
      val titleIds = intArrayOf(
        R.id.pinned_title_0, R.id.pinned_title_1, R.id.pinned_title_2,
        R.id.pinned_title_3, R.id.pinned_title_4, R.id.pinned_title_5
      )

      val maxSlots = when (mode) {
        "2x2" -> 1
        "4x3" -> 6
        else -> 3
      }
      val thumbPx = 300
      val radiusPx = 0f

      for (i in 0 until maxSlots) {
        val item = items.getOrNull(i)
        if (item == null) {
          views.setViewVisibility(slotIds[i], View.INVISIBLE)
          continue
        }
        views.setViewVisibility(slotIds[i], View.VISIBLE)
        views.setTextViewText(titleIds[i], item.title)
        if (mode == "2x2" && i == 0) {
          views.setTextViewText(R.id.pinned_time_0, item.timeLabel)
        }
        views.setOnClickPendingIntent(
          slotIds[i],
          WidgetPrefs.deepLinkPendingIntent(
            context,
            "/recipe/\${item.id}",
            44000 + (appWidgetId % 200) * 10 + i
          )
        )
        val bmp = WidgetImageLoader.getRoundedBitmapOrFetch(
          context,
          item.imageUrl,
          thumbPx,
          radiusPx
        ) {
          refreshWidget(context, appWidgetId)
        }
        if (bmp != null) {
          views.setImageViewBitmap(imgIds[i], bmp)
        } else {
          views.setImageViewResource(imgIds[i], R.drawable.widget_bg_photo_placeholder)
        }
      }

      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}
`;
}

function dailyRecipeWidgetProviderKotlin(pkg) {
  return `package ${pkg}

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.view.View
import android.widget.RemoteViews

class DailyRecipeWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    for (widgetId in appWidgetIds) {
      updateWidget(context, appWidgetManager, widgetId)
    }
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == ACTION_SHUFFLE) {
      WidgetPrefs.incrementDailyShuffleOffset(context)
      refreshAll(context)
    }
  }

  companion object {
    const val ACTION_SHUFFLE = "${pkg}.ACTION_DAILY_WIDGET_SHUFFLE"

    fun refreshAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val component = ComponentName(context, DailyRecipeWidgetProvider::class.java)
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
      val views = RemoteViews(context.packageName, R.layout.widget_daily_recipe)
      val pool = WidgetPrefs.getDailyPool(context)

      // Shuffle button broadcast
      val shuffleIntent = Intent(context, DailyRecipeWidgetProvider::class.java).apply {
        action = ACTION_SHUFFLE
      }
      val piFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      } else {
        PendingIntent.FLAG_UPDATE_CURRENT
      }
      val shufflePi = PendingIntent.getBroadcast(context, 45099, shuffleIntent, piFlags)
      views.setOnClickPendingIntent(R.id.btn_daily_shuffle, shufflePi)

      if (pool.isEmpty()) {
        views.setTextViewText(R.id.daily_recipe_title, "פתחו את האפליקציה לטעינת מתכון יומי")
        views.setViewVisibility(R.id.daily_recipe_meta, View.GONE)
        views.setOnClickPendingIntent(
          R.id.daily_widget_root,
          WidgetPrefs.deepLinkPendingIntent(context, "/home", 45001)
        )
        appWidgetManager.updateAppWidget(appWidgetId, views)
        return
      }

      val idx = ((WidgetPrefs.currentDaySeed() + WidgetPrefs.getDailyShuffleOffset(context)) % pool.size + pool.size) % pool.size
      val item = pool[idx]

      views.setTextViewText(R.id.daily_recipe_title, item.title)

      val metaParts = listOf(item.category, item.timeLabel, item.difficulty).filter { it.isNotEmpty() }
      if (metaParts.isNotEmpty()) {
        views.setViewVisibility(R.id.daily_recipe_meta, View.VISIBLE)
        views.setTextViewText(R.id.daily_recipe_meta, metaParts.joinToString(" · "))
      } else {
        views.setViewVisibility(R.id.daily_recipe_meta, View.GONE)
      }

      views.setOnClickPendingIntent(
        R.id.daily_widget_root,
        WidgetPrefs.deepLinkPendingIntent(context, "/recipe/\${item.id}", 45002)
      )

      val bmp = WidgetImageLoader.getRoundedBitmapOrFetch(
        context,
        item.imageUrl,
        420,
        0f
      ) {
        refreshAll(context)
      }
      if (bmp != null) {
        views.setImageViewBitmap(R.id.daily_recipe_img, bmp)
      } else {
        views.setImageViewResource(R.id.daily_recipe_img, R.drawable.widget_bg_daily_placeholder)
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
  fun savePinnedRecipes(widgetId: Int, recipesJson: String) {
    WidgetPrefs.savePinnedRecipesJson(reactApplicationContext, widgetId, recipesJson)
    PinnedRecipesWidgetProvider.refreshWidget(reactApplicationContext, widgetId)
  }

  @ReactMethod
  fun getPinnedRecipes(widgetId: Int, promise: Promise) {
    promise.resolve(WidgetPrefs.getPinnedRecipesJson(reactApplicationContext, widgetId))
  }

  @ReactMethod
  fun syncDailyPool(recipesJson: String) {
    WidgetPrefs.saveDailyPoolJson(reactApplicationContext, recipesJson)
    DailyRecipeWidgetProvider.refreshAll(reactApplicationContext)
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
        "pinned" -> PinnedRecipesWidgetProvider::class.java
        "daily" -> DailyRecipeWidgetProvider::class.java
        else -> ShortcutsWidgetProvider::class.java
      }
      val provider = ComponentName(reactApplicationContext, cls)
      val requested = manager.requestPinAppWidget(provider, null, null)
      promise.resolve(requested)
    } catch (_: Exception) {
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
  // 1. Register all 4 AppWidgetProvider receivers in AndroidManifest.xml
  let updated = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (!app) return mod;

    const pkg = mod.android?.package || 'com.roiguri.cookbook.e2e';
    app.receiver = app.receiver || [];
    const widgetReceivers = [
      {
        name: '.SearchWidgetProvider',
        label: 'חיפוש מהיר',
        resource: '@xml/widget_search_bar_info',
        extraActions: [],
      },
      {
        name: '.ShortcutsWidgetProvider',
        label: 'חיפוש וקיצורי דרך',
        resource: '@xml/widget_search_shortcuts_info',
        extraActions: [],
      },
      {
        name: '.PinnedRecipesWidgetProvider',
        label: 'המתכונים שלי',
        resource: '@xml/widget_pinned_recipes_info',
        extraActions: [],
      },
      {
        name: '.DailyRecipeWidgetProvider',
        label: 'מה נבשל היום?',
        resource: '@xml/widget_daily_recipe_info',
        extraActions: [`${pkg}.ACTION_DAILY_WIDGET_SHUFFLE`],
      },
    ];

    for (const w of widgetReceivers) {
      app.receiver = app.receiver.filter((r) => r.$?.['android:name'] !== w.name);
      const actions = [
        { $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } },
        ...w.extraActions.map((act) => ({ $: { 'android:name': act } })),
      ];
      app.receiver.push({
        $: {
          'android:name': w.name,
          'android:label': w.label,
          'android:exported': 'false',
        },
        'intent-filter': [{ action: actions }],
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
      writeFileEnsureDir(path.join(resDir, 'drawable/widget_bg_row_card.xml'), BG_ROW_CARD_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/widget_bg_tile.xml'), BG_TILE_XML);
      writeFileEnsureDir(
        path.join(resDir, 'drawable/widget_bg_circle_tile.xml'),
        BG_CIRCLE_TILE_XML,
      );
      writeFileEnsureDir(path.join(resDir, 'drawable/widget_bg_badge.xml'), BG_BADGE_XML);
      writeFileEnsureDir(
        path.join(resDir, 'drawable/widget_bg_photo_placeholder.xml'),
        BG_PHOTO_PLACEHOLDER_XML,
      );
      writeFileEnsureDir(
        path.join(resDir, 'drawable/widget_bg_photo_scrim.xml'),
        BG_PHOTO_SCRIM_XML,
      );
      writeFileEnsureDir(
        path.join(resDir, 'drawable/widget_bg_category_chip.xml'),
        BG_CATEGORY_CHIP_XML,
      );
      writeFileEnsureDir(
        path.join(resDir, 'drawable/widget_bg_daily_placeholder.xml'),
        BG_DAILY_CARD_PLACEHOLDER_XML,
      );
      writeFileEnsureDir(
        path.join(resDir, 'drawable/widget_bg_daily_scrim.xml'),
        BG_DAILY_SCRIM_XML,
      );
      writeFileEnsureDir(
        path.join(resDir, 'drawable/widget_bg_daily_shuffle.xml'),
        BG_DAILY_SHUFFLE_XML,
      );
      writeFileEnsureDir(
        path.join(resDir, 'drawable/ic_widget_refresh_white.xml'),
        IC_REFRESH_WHITE_XML,
      );

      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_home.xml'), IC_HOME_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_plus.xml'), IC_PLUS_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_heart.xml'), IC_HEART_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_meal.xml'), IC_MEAL_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_dice.xml'), IC_DICE_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_edit.xml'), IC_EDIT_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_refresh.xml'), IC_REFRESH_XML);
      writeFileEnsureDir(path.join(resDir, 'drawable/ic_widget_clock.xml'), IC_CLOCK_XML);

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
      writeFileEnsureDir(
        path.join(resDir, 'layout/widget_pinned_empty.xml'),
        LAYOUT_PINNED_EMPTY_XML,
      );
      writeFileEnsureDir(path.join(resDir, 'layout/widget_pinned_2x2.xml'), LAYOUT_PINNED_2X2_XML);
      writeFileEnsureDir(path.join(resDir, 'layout/widget_pinned_4x2.xml'), LAYOUT_PINNED_4X2_XML);
      writeFileEnsureDir(path.join(resDir, 'layout/widget_pinned_4x3.xml'), LAYOUT_PINNED_4X3_XML);
      writeFileEnsureDir(
        path.join(resDir, 'layout/widget_daily_recipe.xml'),
        LAYOUT_DAILY_RECIPE_XML,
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
      writeFileEnsureDir(
        path.join(resDir, 'xml/widget_pinned_recipes_info.xml'),
        PINNED_WIDGET_INFO_XML,
      );
      writeFileEnsureDir(
        path.join(resDir, 'xml/widget_daily_recipe_info.xml'),
        DAILY_WIDGET_INFO_XML,
      );

      // Kotlin sources
      writeFileEnsureDir(path.join(pkgDir, 'WidgetPrefs.kt'), widgetPrefsKotlin(pkg, scheme));
      writeFileEnsureDir(path.join(pkgDir, 'WidgetImageLoader.kt'), widgetImageLoaderKotlin(pkg));
      writeFileEnsureDir(
        path.join(pkgDir, 'SearchWidgetProvider.kt'),
        searchWidgetProviderKotlin(pkg),
      );
      writeFileEnsureDir(
        path.join(pkgDir, 'ShortcutsWidgetProvider.kt'),
        shortcutsWidgetProviderKotlin(pkg),
      );
      writeFileEnsureDir(
        path.join(pkgDir, 'PinnedRecipesWidgetProvider.kt'),
        pinnedRecipesWidgetProviderKotlin(pkg),
      );
      writeFileEnsureDir(
        path.join(pkgDir, 'DailyRecipeWidgetProvider.kt'),
        dailyRecipeWidgetProviderKotlin(pkg),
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

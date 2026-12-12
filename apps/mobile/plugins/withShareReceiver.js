const fs = require('node:fs');
const path = require('node:path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

function shareAuthBridgeModuleKotlin(pkg) {
  return `package ${pkg}

import android.content.Context
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class ShareAuthBridgeModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "ShareAuthBridge"

  @ReactMethod
  fun saveSession(
    uid: String,
    refreshToken: String,
    apiKey: String,
    projectId: String,
    storageBucket: String,
    isApproved: Boolean
  ) {
    val prefs = reactApplicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs
      .edit()
      .putString("uid", uid)
      .putString("refreshToken", refreshToken)
      .putString("apiKey", apiKey)
      .putString("projectId", projectId)
      .putString("storageBucket", storageBucket)
      .putBoolean("isApproved", isApproved)
      .apply()
  }

  @ReactMethod
  fun clearSession() {
    val prefs = reactApplicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit().clear().apply()
  }

  companion object {
    const val PREFS_NAME = "cookbook_share_auth"
  }
}
`;
}

function shareAuthBridgePackageKotlin(pkg) {
  return `package ${pkg}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class ShareAuthBridgePackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(ShareAuthBridgeModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
`;
}

function shareReceiverActivityKotlin(pkg) {
  return `package ${pkg}

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.net.URLEncoder
import java.util.UUID
import java.util.concurrent.Executors

/**
 * Lightweight transparent Android share receiver (Phase 1C).
 *
 * Handles ACTION_SEND (text/plain, images) and ACTION_SEND_MULTIPLE (images)
 * directly in native Kotlin without booting React Native or launching MainActivity.
 * Queues a background import job into users/{uid}/import_jobs/{jobId} via Firebase
 * REST APIs using the signed-in user's refreshed Firebase ID token, shows a brief
 * translucent Hebrew status pill, and returns the user immediately to their source app.
 */
class ShareReceiverActivity : Activity() {

  private val executor = Executors.newSingleThreadExecutor()
  private val mainHandler = Handler(Looper.getMainLooper())

  private lateinit var pillContainer: LinearLayout
  private lateinit var progressView: ProgressBar
  private lateinit var iconView: TextView
  private lateinit var statusTextView: TextView

  private data class ShareSession(
    val uid: String,
    val refreshToken: String,
    val apiKey: String,
    val projectId: String,
    val storageBucket: String,
    val isApproved: Boolean
  )

  private data class NormalizedUrl(
    val url: String,
    val domain: String,
    val mode: String
  )

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    window.setBackgroundDrawableResource(android.R.color.transparent)
    window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)

    setContentView(buildOverlayView())

    val incomingIntent = intent
    executor.execute {
      try {
        handleIncomingShare(incomingIntent)
      } catch (e: Exception) {
        Log.e(TAG, "Share processing failed", e)
        showResultAndFinish("שגיאה בשליחת המתכון — נסו שוב", isError = true)
      }
    }
  }

  override fun onDestroy() {
    super.onDestroy()
    executor.shutdownNow()
  }

  private fun dp(value: Int): Int =
    TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      resources.displayMetrics
    ).toInt()

  private fun buildOverlayView(): View {
    val root = FrameLayout(this).apply {
      layoutParams = FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.MATCH_PARENT,
        FrameLayout.LayoutParams.MATCH_PARENT
      )
      setBackgroundColor(Color.TRANSPARENT)
    }

    pillContainer = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      layoutDirection = View.LAYOUT_DIRECTION_RTL
      setPadding(dp(18), dp(14), dp(18), dp(14))
      elevation = dp(8).toFloat()
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#FBF7EC"))
        cornerRadius = dp(24).toFloat()
        setStroke(dp(1), Color.parseColor("#6A994E"))
      }
    }

    progressView = ProgressBar(this).apply {
      isIndeterminate = true
      val size = dp(20)
      layoutParams = LinearLayout.LayoutParams(size, size).apply {
        marginEnd = dp(10)
      }
    }

    iconView = TextView(this).apply {
      visibility = View.GONE
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply {
        marginEnd = dp(10)
      }
    }

    statusTextView = TextView(this).apply {
      text = "שולח מתכון לספרייה..."
      setTextColor(Color.parseColor("#2E2A25"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      maxLines = 2
    }

    pillContainer.addView(progressView)
    pillContainer.addView(iconView)
    pillContainer.addView(statusTextView)

    val pillParams = FrameLayout.LayoutParams(
      FrameLayout.LayoutParams.WRAP_CONTENT,
      FrameLayout.LayoutParams.WRAP_CONTENT,
      Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
    ).apply {
      bottomMargin = dp(56)
      marginStart = dp(20)
      marginEnd = dp(20)
    }

    root.addView(pillContainer, pillParams)
    return root
  }

  private fun showResultAndFinish(message: String, isError: Boolean) {
    mainHandler.post {
      if (isFinishing || isDestroyed) return@post
      progressView.visibility = View.GONE
      iconView.visibility = View.VISIBLE
      iconView.text = if (isError) "!" else "✓"
      iconView.setTextColor(
        if (isError) Color.parseColor("#BC4749") else Color.parseColor("#386641")
      )
      statusTextView.text = message
      (pillContainer.background as? GradientDrawable)?.setStroke(
        dp(1),
        if (isError) Color.parseColor("#BC4749") else Color.parseColor("#6A994E")
      )
      mainHandler.postDelayed(
        {
          if (!isFinishing && !isDestroyed) {
            finishAndRemoveTask()
            @Suppress("DEPRECATION")
            overridePendingTransition(0, 0)
          }
        },
        if (isError) 2000L else 1350L
      )
    }
  }

  private fun readSession(): ShareSession? {
    val prefs = getSharedPreferences(ShareAuthBridgeModule.PREFS_NAME, Context.MODE_PRIVATE)
    val uid = prefs.getString("uid", null)?.trim().orEmpty()
    val refreshToken = prefs.getString("refreshToken", null)?.trim().orEmpty()
    val apiKey = prefs.getString("apiKey", null)?.trim().orEmpty()
    val projectId = prefs.getString("projectId", null)?.trim().orEmpty()
    val storageBucket = prefs.getString("storageBucket", null)?.trim().orEmpty()
    val isApproved = prefs.getBoolean("isApproved", false)
    if (uid.isEmpty() || refreshToken.isEmpty() || apiKey.isEmpty() || projectId.isEmpty()) {
      return null
    }
    return ShareSession(uid, refreshToken, apiKey, projectId, storageBucket, isApproved)
  }

  private fun handleIncomingShare(incoming: Intent?) {
    val session = readSession()
    if (session == null) {
      showResultAndFinish("יש להתחבר לאפליקציה כדי לשתף מתכונים", isError = true)
      return
    }
    if (!session.isApproved) {
      showResultAndFinish("ייבוא מתכון אוטומטי זמין למשתמשים מאושרים בלבד", isError = true)
      return
    }

    val action = incoming?.action
    val mimeType = incoming?.type ?: ""

    if (action == Intent.ACTION_SEND_MULTIPLE && mimeType.startsWith("image/", ignoreCase = true)) {
      val uris = extractMultipleImageUris(incoming).take(MAX_IMPORT_IMAGES)
      if (uris.isEmpty()) {
        showResultAndFinish("לא נמצאו תמונות תקינות לייבוא", isError = true)
        return
      }
      queueImages(session, uris)
      return
    }

    if (action == Intent.ACTION_SEND && mimeType.startsWith("image/", ignoreCase = true)) {
      val uri = extractSingleImageUri(incoming)
      if (uri != null) {
        queueImages(session, listOf(uri))
        return
      }
    }

    if (action == Intent.ACTION_SEND) {
      val sharedText = incoming.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
      val normalized = extractAndNormalizeUrl(sharedText)
      if (normalized == null) {
        showResultAndFinish("לא נמצא קישור תקין לייבוא", isError = true)
        return
      }
      queueUrlOrVideo(session, normalized)
      return
    }

    showResultAndFinish("סוג שיתוף לא נתמך", isError = true)
  }

  private fun extractSingleImageUri(intent: Intent): Uri? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri
    }

  private fun extractMultipleImageUris(intent: Intent): List<Uri> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)?.filterNotNull()
        ?: emptyList()
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.filterNotNull() ?: emptyList()
    }

  private fun extractAndNormalizeUrl(rawText: String): NormalizedUrl? {
    if (rawText.isBlank()) return null
    val match = Regex("https?://\\\\S+", RegexOption.IGNORE_CASE).find(rawText) ?: return null
    val candidate = match.value.trimEnd('.', ',', ';', ':', '!', '?', ')', ']', '}', '>', '"', '\\'')
    return try {
      val uri = URI(candidate)
      val scheme = uri.scheme?.lowercase() ?: return null
      if (scheme != "http" && scheme != "https") return null
      val rawHost = uri.host?.lowercase() ?: return null
      val domain = rawHost.removePrefix("www.").removePrefix("m.").removePrefix("mobile.")

      // Strip common tracking parameters while preserving functional query params
      val keptParams = mutableListOf<String>()
      val rawQuery = uri.rawQuery
      if (!rawQuery.isNullOrEmpty()) {
        for (pair in rawQuery.split("&")) {
          if (pair.isEmpty()) continue
          val key = pair.substringBefore("=").lowercase()
          if (key.startsWith("utm_") || TRACKING_PARAMS.contains(key)) continue
          keptParams.add(pair)
        }
      }

      val cleanQuery = if (keptParams.isEmpty()) null else keptParams.joinToString("&")
      val cleanUri = URI(
        scheme,
        uri.rawUserInfo,
        rawHost,
        uri.port,
        uri.rawPath,
        cleanQuery,
        null
      )
      val normalizedStr = cleanUri.toASCIIString()
      val isYouTube = isYouTubeUrl(domain, uri.rawPath.orEmpty(), cleanQuery.orEmpty())
      NormalizedUrl(
        url = normalizedStr,
        domain = domain,
        mode = if (isYouTube) "video" else "url"
      )
    } catch (_: Exception) {
      null
    }
  }

  private fun isYouTubeUrl(domain: String, path: String, query: String): Boolean {
    if (domain == "youtu.be") {
      return path.trim('/').isNotEmpty()
    }
    if (domain == "youtube.com" || domain == "music.youtube.com") {
      if (path.startsWith("/shorts/") || path.startsWith("/embed/") || path.startsWith("/live/")) {
        return true
      }
      if (path == "/watch" && Regex("(^|&)v=[^&]+").containsMatchIn(query)) {
        return true
      }
    }
    return false
  }

  private fun fetchFreshIdToken(session: ShareSession): String {
    val endpoint = URL(
      "https://securetoken.googleapis.com/v1/token?key=\${URLEncoder.encode(session.apiKey, "UTF-8")}"
    )
    val conn = (endpoint.openConnection() as HttpURLConnection).apply {
      requestMethod = "POST"
      connectTimeout = 10000
      readTimeout = 10000
      doOutput = true
      setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
    }
    try {
      val body = "grant_type=refresh_token&refresh_token=\${URLEncoder.encode(session.refreshToken, "UTF-8")}"
      OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(body) }
      val code = conn.responseCode
      val respText = (if (code in 200..299) conn.inputStream else conn.errorStream)
        ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
      if (code !in 200..299) {
        throw RuntimeException("Token refresh failed ($code): $respText")
      }
      val json = JSONObject(respText)
      val idToken = json.optString("id_token", "")
      if (idToken.isEmpty()) throw RuntimeException("Missing id_token in refresh response")
      return idToken
    } finally {
      conn.disconnect()
    }
  }

  private fun hasExistingActiveOrReadyUrlJob(
    session: ShareSession,
    idToken: String,
    sourceUrl: String
  ): Boolean {
    return try {
      val endpoint = URL(
        "https://firestore.googleapis.com/v1/projects/\${session.projectId}/databases/(default)/documents/users/\${session.uid}:runQuery"
      )
      val queryBody = JSONObject().put(
        "structuredQuery",
        JSONObject()
          .put("from", JSONArray().put(JSONObject().put("collectionId", "import_jobs")))
          .put(
            "where",
            JSONObject().put(
              "fieldFilter",
              JSONObject()
                .put("field", JSONObject().put("fieldPath", "sourceUrl"))
                .put("op", "EQUAL")
                .put("value", JSONObject().put("stringValue", sourceUrl))
            )
          )
          .put("limit", 5)
      )
      val conn = (endpoint.openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = 8000
        readTimeout = 8000
        doOutput = true
        setRequestProperty("Authorization", "Bearer $idToken")
        setRequestProperty("Content-Type", "application/json; charset=utf-8")
      }
      try {
        OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(queryBody.toString()) }
        if (conn.responseCode !in 200..299) return false
        val text = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        val arr = JSONArray(text)
        for (i in 0 until arr.length()) {
          val docObj = arr.optJSONObject(i)?.optJSONObject("document") ?: continue
          val status = docObj.optJSONObject("fields")
            ?.optJSONObject("status")
            ?.optString("stringValue", "")
          if (status == "queued" || status == "processing" || status == "ready") {
            return true
          }
        }
        false
      } finally {
        conn.disconnect()
      }
    } catch (_: Exception) {
      false
    }
  }

  private fun queueUrlOrVideo(session: ShareSession, normalized: NormalizedUrl) {
    val idToken = fetchFreshIdToken(session)
    if (hasExistingActiveOrReadyUrlJob(session, idToken, normalized.url)) {
      showResultAndFinish("המתכון הזה כבר מחכה בספרייה ✓", isError = false)
      return
    }
    val jobId = "shr_\${System.currentTimeMillis().toString(36)}_\${UUID.randomUUID().toString().take(8)}"
    createImportJobDocument(
      session = session,
      idToken = idToken,
      jobId = jobId,
      mode = normalized.mode,
      sourceUrl = normalized.url,
      sourceDomain = normalized.domain,
      tempImagePaths = emptyList()
    )
    showResultAndFinish("המתכון בדרך לספרייה שלך ✓", isError = false)
  }

  private fun queueImages(session: ShareSession, uris: List<Uri>) {
    if (session.storageBucket.isEmpty()) {
      showResultAndFinish("שגיאה בהגדרת אחסון התמונות", isError = true)
      return
    }
    val jpegBuffers = uris.mapNotNull { decodeAndResizeToJpeg(it) }
    if (jpegBuffers.isEmpty()) {
      showResultAndFinish("לא הצלחנו לקרוא את התמונה ששותפה", isError = true)
      return
    }

    val idToken = fetchFreshIdToken(session)
    val jobId = "shr_\${System.currentTimeMillis().toString(36)}_\${UUID.randomUUID().toString().take(8)}"
    val uploadedPaths = mutableListOf<String>()

    jpegBuffers.forEachIndexed { index, bytes ->
      val storagePath = "users/\${session.uid}/import-temp/$jobId/$index.jpg"
      uploadTempImage(session, idToken, storagePath, bytes)
      uploadedPaths.add(storagePath)
    }

    createImportJobDocument(
      session = session,
      idToken = idToken,
      jobId = jobId,
      mode = "image",
      sourceUrl = null,
      sourceDomain = null,
      tempImagePaths = uploadedPaths
    )
    showResultAndFinish("המתכון בדרך לספרייה שלך ✓", isError = false)
  }

  private fun decodeAndResizeToJpeg(uri: Uri): ByteArray? {
    return try {
      val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, boundsOpts) }
      val rawW = boundsOpts.outWidth
      val rawH = boundsOpts.outHeight
      if (rawW <= 0 || rawH <= 0) return null

      var sampleSize = 1
      while (rawW / (sampleSize * 2) >= MAX_IMAGE_EDGE_PX || rawH / (sampleSize * 2) >= MAX_IMAGE_EDGE_PX) {
        sampleSize *= 2
      }

      val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
      val decoded = contentResolver.openInputStream(uri)?.use {
        BitmapFactory.decodeStream(it, null, decodeOpts)
      } ?: return null

      val maxEdge = maxOf(decoded.width, decoded.height)
      val scaled = if (maxEdge > MAX_IMAGE_EDGE_PX) {
        val ratio = MAX_IMAGE_EDGE_PX.toFloat() / maxEdge.toFloat()
        val matrix = Matrix().apply { postScale(ratio, ratio) }
        val resized = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
        if (resized != decoded) decoded.recycle()
        resized
      } else {
        decoded
      }

      val baos = ByteArrayOutputStream()
      scaled.compress(Bitmap.CompressFormat.JPEG, 80, baos)
      scaled.recycle()
      baos.toByteArray()
    } catch (e: Exception) {
      Log.w(TAG, "Failed to decode shared image $uri", e)
      null
    }
  }

  private fun uploadTempImage(
    session: ShareSession,
    idToken: String,
    storagePath: String,
    jpegBytes: ByteArray
  ) {
    val bucket = session.storageBucket.removePrefix("gs://").trimEnd('/')
    val encodedName = URLEncoder.encode(storagePath, "UTF-8")
    val endpoint = URL(
      "https://firebasestorage.googleapis.com/v0/b/\${URLEncoder.encode(bucket, "UTF-8")}/o?uploadType=multipart&name=$encodedName"
    )
    val boundary = "cookbook_share_\${System.currentTimeMillis()}"
    val metadataJson = JSONObject()
      .put("name", storagePath)
      .put("contentType", "image/jpeg")
      .put("metadata", JSONObject().put("uploadedBy", session.uid))
      .toString()

    val preamble = (
      "--$boundary\\r\\n" +
        "Content-Type: application/json; charset=utf-8\\r\\n\\r\\n" +
        "$metadataJson\\r\\n" +
        "--$boundary\\r\\n" +
        "Content-Type: image/jpeg\\r\\n\\r\\n"
      ).toByteArray(Charsets.UTF_8)
    val epilogue = "\\r\\n--$boundary--".toByteArray(Charsets.UTF_8)

    val conn = (endpoint.openConnection() as HttpURLConnection).apply {
      requestMethod = "POST"
      connectTimeout = 15000
      readTimeout = 20000
      doOutput = true
      setRequestProperty("Authorization", "Firebase $idToken")
      setRequestProperty("Content-Type", "multipart/related; boundary=$boundary")
      setRequestProperty("X-Goog-Upload-Protocol", "multipart")
    }
    try {
      conn.outputStream.use { out ->
        out.write(preamble)
        out.write(jpegBytes)
        out.write(epilogue)
      }
      val code = conn.responseCode
      if (code !in 200..299) {
        val err = conn.errorStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
        throw RuntimeException("Storage upload failed ($code): $err")
      }
    } finally {
      conn.disconnect()
    }
  }

  private fun createImportJobDocument(
    session: ShareSession,
    idToken: String,
    jobId: String,
    mode: String,
    sourceUrl: String?,
    sourceDomain: String?,
    tempImagePaths: List<String>
  ) {
    val docName = "projects/\${session.projectId}/databases/(default)/documents/users/\${session.uid}/import_jobs/$jobId"
    val tempPathsArray = JSONObject()
    if (tempImagePaths.isNotEmpty()) {
      val vals = JSONArray()
      for (p in tempImagePaths) {
        vals.put(JSONObject().put("stringValue", p))
      }
      tempPathsArray.put("values", vals)
    }

    val fields = JSONObject()
      .put("userId", JSONObject().put("stringValue", session.uid))
      .put("mode", JSONObject().put("stringValue", mode))
      .put("status", JSONObject().put("stringValue", "queued"))
      .put(
        "sourceUrl",
        if (sourceUrl != null) JSONObject().put("stringValue", sourceUrl)
        else JSONObject().put("nullValue", JSONObject.NULL)
      )
      .put(
        "sourceDomain",
        if (sourceDomain != null) JSONObject().put("stringValue", sourceDomain)
        else JSONObject().put("nullValue", JSONObject.NULL)
      )
      .put("tempImagePaths", JSONObject().put("arrayValue", tempPathsArray))
      .put("extractedData", JSONObject().put("nullValue", JSONObject.NULL))
      .put("errorCode", JSONObject().put("nullValue", JSONObject.NULL))
      .put("errorMessage", JSONObject().put("nullValue", JSONObject.NULL))
      .put("completedAt", JSONObject().put("nullValue", JSONObject.NULL))

    val writeOp = JSONObject()
      .put(
        "update",
        JSONObject()
          .put("name", docName)
          .put("fields", fields)
      )
      .put("currentDocument", JSONObject().put("exists", false))
      .put(
        "updateTransforms",
        JSONArray()
          .put(JSONObject().put("fieldPath", "createdAt").put("setToServerValue", "REQUEST_TIME"))
          .put(JSONObject().put("fieldPath", "updatedAt").put("setToServerValue", "REQUEST_TIME"))
      )

    val commitBody = JSONObject().put("writes", JSONArray().put(writeOp))
    val endpoint = URL(
      "https://firestore.googleapis.com/v1/projects/\${session.projectId}/databases/(default)/documents:commit"
    )
    val conn = (endpoint.openConnection() as HttpURLConnection).apply {
      requestMethod = "POST"
      connectTimeout = 10000
      readTimeout = 10000
      doOutput = true
      setRequestProperty("Authorization", "Bearer $idToken")
      setRequestProperty("Content-Type", "application/json; charset=utf-8")
    }
    try {
      OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(commitBody.toString()) }
      val code = conn.responseCode
      if (code !in 200..299) {
        val err = conn.errorStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
        throw RuntimeException("Firestore commit failed ($code): $err")
      }
    } finally {
      conn.disconnect()
    }
  }

  companion object {
    private const val TAG = "ShareReceiverActivity"
    private const val MAX_IMPORT_IMAGES = 5
    private const val MAX_IMAGE_EDGE_PX = 1024

    private val TRACKING_PARAMS = setOf(
      "fbclid",
      "gclid",
      "dclid",
      "msclkid",
      "igsh",
      "igshid",
      "si",
      "ref",
      "ref_src",
      "ref_url",
      "share_id",
      "feature",
      "pp",
      "s",
      "context",
      "sender_device",
      "is_from_webapp",
      "is_copy_url"
    )
  }
}
`;
}

function withShareReceiver(config) {
  // 1. Register transparent ShareReceiverActivity in AndroidManifest.xml
  let updated = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (!app) return mod;

    app.activity = app.activity || [];

    // Remove legacy ACTION_SEND intent-filter from MainActivity so Cookbook appears once in Share Sheet
    const mainActivity = app.activity.find((act) => act.$['android:name'] === '.MainActivity');
    if (mainActivity && Array.isArray(mainActivity['intent-filter'])) {
      mainActivity['intent-filter'] = mainActivity['intent-filter'].filter(
        (f) => !f.action?.some((a) => a.$['android:name'] === 'android.intent.action.SEND'),
      );
    }

    // Add or replace .ShareReceiverActivity
    app.activity = app.activity.filter((act) => act.$['android:name'] !== '.ShareReceiverActivity');
    app.activity.push({
      $: {
        'android:name': '.ShareReceiverActivity',
        'android:exported': 'true',
        'android:excludeFromRecents': 'true',
        'android:noHistory': 'true',
        'android:taskAffinity': '',
        'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
      },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          data: [{ $: { 'android:mimeType': 'text/plain' } }],
        },
        {
          action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          data: [{ $: { 'android:mimeType': 'image/*' } }],
        },
        {
          action: [{ $: { 'android:name': 'android.intent.action.SEND_MULTIPLE' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          data: [{ $: { 'android:mimeType': 'image/*' } }],
        },
      ],
    });

    return mod;
  });

  // 2. Write Kotlin sources into android/app/src/main/java/<package>/
  updated = withDangerousMod(updated, [
    'android',
    async (mod) => {
      const pkg = mod.android?.package || 'com.roiguri.cookbook.e2e';
      const pkgDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app/src/main/java',
        ...pkg.split('.'),
      );
      fs.mkdirSync(pkgDir, { recursive: true });
      fs.writeFileSync(
        path.join(pkgDir, 'ShareAuthBridgeModule.kt'),
        shareAuthBridgeModuleKotlin(pkg),
        'utf8',
      );
      fs.writeFileSync(
        path.join(pkgDir, 'ShareAuthBridgePackage.kt'),
        shareAuthBridgePackageKotlin(pkg),
        'utf8',
      );
      fs.writeFileSync(
        path.join(pkgDir, 'ShareReceiverActivity.kt'),
        shareReceiverActivityKotlin(pkg),
        'utf8',
      );
      return mod;
    },
  ]);

  // 3. Register ShareAuthBridgePackage() in MainApplication.kt
  updated = withMainApplication(updated, (mod) => {
    let contents = mod.modResults.contents;
    if (!contents.includes('ShareAuthBridgePackage()')) {
      contents = contents.replace(
        'return packages',
        'packages.add(ShareAuthBridgePackage())\n            return packages',
      );
    }
    mod.modResults.contents = contents;
    return mod;
  });

  return updated;
}

module.exports = { withShareReceiver };

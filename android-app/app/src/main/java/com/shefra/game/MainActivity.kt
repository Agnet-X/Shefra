package com.shefra.game

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom

class MainActivity : Activity() {
    companion object {
        private const val APP_URL = "https://shafra-game.vercel.app"
        private const val APP_HOST = "shafra-game.vercel.app"
        private const val RELEASE_VERSION_URL =
            "https://github.com/Agnet-X/Shefra/releases/latest/download/version.json"
        private const val DEFAULT_APK_URL =
            "https://github.com/Agnet-X/Shefra/releases/latest/download/Shefra-Android.apk"
        private const val PREFS_NAME = "shefra_auth_prefs"
        private const val KEY_PENDING_STATE = "pending_oauth_state"
    }

    private lateinit var webView: WebView
    private var lastAuthPayloadJson: String? = null
    private var pageReady = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.decorView.setBackgroundColor(Color.parseColor("#0B1120"))

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0B1120"))
            overScrollMode = WebView.OVER_SCROLL_NEVER
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.setSupportZoom(false)
            settings.builtInZoomControls = false
            settings.displayZoomControls = false
            settings.mediaPlaybackRequiresUserGesture = false
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                settings.safeBrowsingEnabled = true
            }
            addJavascriptInterface(ShefraBridge(), "shefraAndroid")
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    return handleNavigation(uri)
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    pageReady = true
                    flushPendingAuthPayload()
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    super.onReceivedError(view, request, error)
                    if (request?.isForMainFrame == true) {
                        val failingUrl = request.url?.toString().orEmpty()
                        if (failingUrl.startsWith(APP_URL)) {
                            showOfflinePage()
                        }
                    }
                }
            }
        }

        val fallbackStatusBarPx = getStatusBarHeightPx()
        val topSpacer = View(this).apply {
            setBackgroundColor(Color.parseColor("#0B1120"))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                fallbackStatusBarPx
            )
        }
        val bottomSpacer = View(this).apply {
            setBackgroundColor(Color.parseColor("#0B1120"))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0
            )
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0B1120"))
            addView(topSpacer)
            addView(
                webView,
                LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    0,
                    1f
                )
            )
            addView(bottomSpacer)
        }

        container.setOnApplyWindowInsetsListener { _, insets ->
            val topPx: Int
            val bottomPx: Int
            val leftPx: Int
            val rightPx: Int
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val bars = insets.getInsets(
                    WindowInsets.Type.systemBars() or
                        WindowInsets.Type.displayCutout() or
                        WindowInsets.Type.ime()
                )
                topPx = maxOf(bars.top, fallbackStatusBarPx)
                bottomPx = bars.bottom
                leftPx = bars.left
                rightPx = bars.right
            } else {
                @Suppress("DEPRECATION")
                topPx = maxOf(insets.systemWindowInsetTop, fallbackStatusBarPx)
                @Suppress("DEPRECATION")
                bottomPx = insets.systemWindowInsetBottom
                @Suppress("DEPRECATION")
                leftPx = insets.systemWindowInsetLeft
                @Suppress("DEPRECATION")
                rightPx = insets.systemWindowInsetRight
            }

            (topSpacer.layoutParams as LinearLayout.LayoutParams).height = topPx
            topSpacer.requestLayout()
            (bottomSpacer.layoutParams as LinearLayout.LayoutParams).height = bottomPx
            bottomSpacer.requestLayout()
            container.setPadding(leftPx, 0, rightPx, 0)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowInsets.CONSUMED
            } else {
                @Suppress("DEPRECATION")
                insets.consumeSystemWindowInsets()
            }
        }

        setContentView(container)
        container.requestApplyInsets()

        val initialRoom = extractRoomCode(intent?.data)
        val startUrl = if (initialRoom != null) {
            "$APP_URL/?room=${Uri.encode(initialRoom)}"
        } else {
            APP_URL
        }

        handleAuthIntent(intent)
        webView.loadUrl(startUrl)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (handleAuthIntent(intent)) return

        val roomCode = extractRoomCode(intent.data)
        if (roomCode != null) {
            webView.loadUrl("$APP_URL/?room=${Uri.encode(roomCode)}")
        }
    }

    private fun handleNavigation(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme == "shefra") {
            val roomCode = extractRoomCode(uri)
            if (roomCode != null) {
                webView.loadUrl("$APP_URL/?room=${Uri.encode(roomCode)}")
            }
            return true
        }
        val host = uri.host?.lowercase().orEmpty()
        if (scheme == "https" && (host == APP_HOST || host.endsWith(".$APP_HOST"))) {
            return false
        }
        if (scheme == "http" || scheme == "https") {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, uri))
            } catch (_: Exception) {
                // ignore if no browser installed
            }
            return true
        }
        return true
    }

    private fun getStatusBarHeightPx(): Int {
        val resourceId = resources.getIdentifier("status_bar_height", "dimen", "android")
        val fromRes = if (resourceId > 0) resources.getDimensionPixelSize(resourceId) else 0
        val minFallback = (28 * resources.displayMetrics.density).toInt()
        return maxOf(fromRes, minFallback)
    }

    private fun extractRoomCode(uri: Uri?): String? {
        if (uri == null) return null
        if (uri.scheme.equals("shefra", ignoreCase = true) && uri.host.equals("room", ignoreCase = true)) {
            val code = uri.lastPathSegment?.uppercase()?.trim().orEmpty()
            if (Regex("^[A-HJ-NP-Z2-9]{5}$").matches(code)) return code
        }
        val param = uri.getQueryParameter("room")?.uppercase()?.trim().orEmpty()
        if (Regex("^[A-HJ-NP-Z2-9]{5}$").matches(param)) return param
        return null
    }

    private fun getSavedState(): String? {
        return getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_PENDING_STATE, null)
    }

    private fun saveState(state: String?) {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .apply {
                if (state == null) remove(KEY_PENDING_STATE)
                else putString(KEY_PENDING_STATE, state)
            }
            .apply()
    }

    private fun handleAuthIntent(intent: Intent?): Boolean {
        val uri = intent?.data ?: return false
        if (!uri.scheme.equals("shefra", ignoreCase = true) || !uri.host.equals("auth", ignoreCase = true)) {
            return false
        }

        val expectedState = getSavedState()
        val receivedState = uri.getQueryParameter("state")
        saveState(null)

        if (expectedState.isNullOrEmpty() || receivedState.isNullOrEmpty()) {
            deliverAuthResult(JSONObject().put("ok", false).put("error", "missing_state").toString())
            return true
        }

        val matches = MessageDigest.isEqual(
            expectedState.toByteArray(Charsets.UTF_8),
            receivedState.toByteArray(Charsets.UTF_8)
        )
        if (!matches) {
            deliverAuthResult(JSONObject().put("ok", false).put("error", "invalid_state").toString())
            return true
        }

        val idToken = uri.getQueryParameter("idToken")
        val accessToken = uri.getQueryParameter("accessToken")
        if (idToken.isNullOrEmpty()) {
            deliverAuthResult(JSONObject().put("ok", false).put("error", "missing_token").toString())
            return true
        }

        val payload = JSONObject()
            .put("ok", true)
            .put("idToken", idToken)
            .apply {
                if (!accessToken.isNullOrEmpty()) put("accessToken", accessToken)
            }
            .toString()

        deliverAuthResult(payload)
        return true
    }

    private fun deliverAuthResult(jsonPayload: String) {
        if (!pageReady) {
            lastAuthPayloadJson = jsonPayload
            return
        }
        val escaped = JSONObject.quote(jsonPayload)
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__onShefraAndroidAuth && window.__onShefraAndroidAuth(JSON.parse($escaped));",
                null
            )
        }
    }

    private fun flushPendingAuthPayload() {
        val pending = lastAuthPayloadJson ?: return
        lastAuthPayloadJson = null
        deliverAuthResult(pending)
    }

    private fun showOfflinePage() {
        val html = """
            <!doctype html>
            <html lang="ar" dir="rtl">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width,initial-scale=1" />
              <style>
                body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#0B1120;color:#F8FAFC;font-family:sans-serif;text-align:center}
                .card{max-width:340px;width:100%;background:#111827;border:1px solid #1E293B;border-radius:20px;padding:28px}
                h1{margin:0 0 10px;font-size:20px}
                p{margin:0 0 20px;color:#CBD5E1;font-size:14px;line-height:1.7}
                button{width:100%;padding:12px;border:0;border-radius:12px;background:#2563EB;color:#fff;font-size:15px;font-weight:700}
              </style>
            </head>
            <body>
              <div class="card">
                <h1>تعذر الاتصال بشفرة</h1>
                <p>تأكد من اتصال الإنترنت وحاول مرة تانية.</p>
                <button onclick="location.href='$APP_URL'">إعادة المحاولة</button>
              </div>
            </body>
            </html>
        """.trimIndent()
        webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            @Suppress("DEPRECATION")
            super.onBackPressed()
        }
    }

    private fun deliverUpdateResult(jsonPayload: String) {
        val escaped = JSONObject.quote(jsonPayload)
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__onShefraAndroidUpdateCheck && window.__onShefraAndroidUpdateCheck(JSON.parse($escaped));",
                null
            )
        }
    }

    private fun fetchJsonWithRedirects(urlStr: String): JSONObject? {
        var currentUrl = urlStr
        for (i in 0 until 5) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = true
                connectTimeout = 7000
                readTimeout = 7000
                useCaches = false
                setRequestProperty("Cache-Control", "no-cache")
            }
            try {
                val code = conn.responseCode
                if (code in 300..399) {
                    val loc = conn.getHeaderField("Location") ?: return null
                    currentUrl = loc
                    continue
                }
                if (code !in 200..299) return null
                val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                return JSONObject(body)
            } finally {
                conn.disconnect()
            }
        }
        return null
    }

    inner class ShefraBridge {
        @JavascriptInterface
        fun isAndroid(): Boolean = true

        @JavascriptInterface
        fun openExternal(url: String) {
            if (!url.startsWith("https://")) return
            runOnUiThread {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    })
                } catch (_: Exception) {
                    // ignore
                }
            }
        }

        @JavascriptInterface
        fun checkForUpdate() {
            Thread {
                val currentBuild = BuildConfig.APP_BUILD
                val currentVersion = BuildConfig.APP_VERSION
                val candidates = listOf(
                    "$RELEASE_VERSION_URL?t=${System.currentTimeMillis()}",
                    "$APP_URL/version.json?t=${System.currentTimeMillis()}"
                )
                for (url in candidates) {
                    try {
                        val data = fetchJsonWithRedirects(url) ?: continue
                        val latestBuild = data.optInt("build", 0)
                        val latestVersion = data.optString("version", currentVersion)
                        val mandatory = data.optBoolean("mandatory", true)
                        val rawApkUrl = data.optString("apkUrl", DEFAULT_APK_URL)
                        val downloadUrl = if (rawApkUrl.startsWith("https://")) rawApkUrl else DEFAULT_APK_URL

                        val result = JSONObject()
                            .put("updateRequired", latestBuild > currentBuild)
                            .put("mandatory", if (latestBuild > currentBuild) mandatory else false)
                            .put("currentVersion", currentVersion)
                            .put("currentBuild", currentBuild)
                            .put("latestVersion", latestVersion)
                            .put("latestBuild", latestBuild)
                            .put("downloadUrl", downloadUrl)
                            .put("notesAr", data.optString("notesAr", ""))
                            .put("notesEn", data.optString("notesEn", ""))
                        deliverUpdateResult(result.toString())
                        return@Thread
                    } catch (_: Exception) {
                        // try fallback source
                    }
                }
                val offline = JSONObject()
                    .put("updateRequired", false)
                    .put("mandatory", false)
                    .put("offline", true)
                    .put("currentVersion", currentVersion)
                    .put("currentBuild", currentBuild)
                    .put("latestVersion", currentVersion)
                    .put("latestBuild", currentBuild)
                    .put("downloadUrl", DEFAULT_APK_URL)
                deliverUpdateResult(offline.toString())
            }.start()
        }

        @JavascriptInterface
        fun startBrowserAuth() {
            val bytes = ByteArray(24)
            SecureRandom().nextBytes(bytes)
            val state = bytes.joinToString("") { "%02x".format(it) }
            saveState(state)

            val authUri = Uri.parse("$APP_URL/?mobile_auth=1&state=${Uri.encode(state)}")
            runOnUiThread {
                try {
                    val viewIntent = Intent(Intent.ACTION_VIEW, authUri).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    startActivity(viewIntent)
                } catch (_: Exception) {
                    saveState(null)
                    deliverAuthResult(JSONObject().put("ok", false).put("error", "no_browser").toString())
                }
            }
        }
    }
}

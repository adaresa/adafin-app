package expo.modules.herocarousel

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

/**
 * Image loader with a memory cache, as iOS's; every request carries JS's custom headers (auth
 * proxies). Fetches run on a process-wide scope, one per URL, so a card paged away mid-download
 * hands its fetch to the next one that asks.
 */
internal object HeroImageLoader {
  // Ten backdrops of a few MB each stay reachable while the carousel is on screen.
  private const val MAX_CACHE_BYTES = 48 * 1024 * 1024

  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

  private val cache = object : LruCache<String, Bitmap>(MAX_CACHE_BYTES) {
    override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount
  }

  private val inflight = ConcurrentHashMap<String, Deferred<Bitmap?>>()

  fun cached(url: String): Bitmap? = cache.get(url)

  suspend fun load(url: String, headers: Map<String, String>): Bitmap? {
    cache.get(url)?.let { return it }

    val deferred = inflight[url] ?: run {
      val fetch = scope.async(start = CoroutineStart.LAZY) { fetch(url, headers) }
      // Whoever registers first owns the fetch; the loser is never started.
      val existing = inflight.putIfAbsent(url, fetch)
      if (existing != null) {
        fetch.cancel()
        existing
      } else {
        fetch.start()
        fetch
      }
    }
    return deferred.await()
  }

  private fun fetch(url: String, headers: Map<String, String>): Bitmap? {
    return try {
      val connection = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 10_000
        readTimeout = 20_000
        for ((name, value) in headers) {
          setRequestProperty(name, value)
        }
      }
      try {
        if (connection.responseCode !in 200..299) {
          return null
        }
        connection.inputStream.use { BitmapFactory.decodeStream(it) }
          ?.also { cache.put(url, it) }
      } finally {
        connection.disconnect()
      }
    } catch (_: Exception) {
      null
    } finally {
      inflight.remove(url)
    }
  }
}

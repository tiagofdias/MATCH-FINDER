package com.tiagofdias.matchfinder

import android.app.Application
import coil.ImageLoader
import coil.ImageLoaderFactory

class MatchFinderApp : Application(), ImageLoaderFactory {
    override fun newImageLoader() = ImageLoader.Builder(this).crossfade(150).respectCacheHeaders(false).build()
}

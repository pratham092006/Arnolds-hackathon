package com.example.cyber_suraksha

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.provider.Settings
import android.service.voice.VoiceInteractionService
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "cyber_suraksha/assistant")
            .setMethodCallHandler { call, result ->
                val apiUrl = call.argument<String>("apiUrl")
                val demoUser = call.argument<String>("demoUser")
                when (call.method) {
                    "configure" -> {
                        if (apiUrl != null && demoUser != null) {
                            assistantSettings(this).edit()
                                .putString("apiUrl", apiUrl)
                                .putString("demoUser", demoUser)
                                .apply()
                        }
                        result.success(null)
                    }
                    "isActive" -> result.success(VoiceInteractionService.isActiveService(
                        this, ComponentName(this, ScamAssistantService::class.java),
                    ))
                    "openSettings" -> {
                        try {
                            startActivity(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))
                            result.success(null)
                        } catch (_: ActivityNotFoundException) {
                            result.error("settings_unavailable", "Open Settings and look for Digital assistant app.", null)
                        }
                    }
                    else -> result.notImplemented()
                }
            }
    }
}

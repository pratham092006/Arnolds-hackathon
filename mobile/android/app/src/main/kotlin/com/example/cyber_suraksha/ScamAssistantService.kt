package com.example.cyber_suraksha

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.service.voice.VoiceInteractionService
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.speech.RecognitionService
import android.speech.SpeechRecognizer

class ScamAssistantService : VoiceInteractionService()

class ScamAssistantSessionService : VoiceInteractionSessionService() {
    override fun onNewSession(args: Bundle?): VoiceInteractionSession = ScamAssistantSession(this)
}

// Android requires this service in assistant metadata. This assistant accepts typed input.
class TextOnlyRecognitionService : RecognitionService() {
    override fun onStartListening(intent: Intent?, listener: Callback) {
        listener.error(SpeechRecognizer.ERROR_CLIENT)
    }

    override fun onStopListening(listener: Callback) = Unit
    override fun onCancel(listener: Callback) = Unit
}

internal fun assistantSettings(context: Context) =
    context.getSharedPreferences("scam_assistant", Context.MODE_PRIVATE)

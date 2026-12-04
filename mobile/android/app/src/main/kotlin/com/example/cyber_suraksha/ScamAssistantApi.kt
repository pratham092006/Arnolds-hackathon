package com.example.cyber_suraksha

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

internal data class AssistantAnswer(val text: String, val question: String)

internal class AssistantRequestException(message: String) : IOException(message)

internal class ScamAssistantApi(context: Context) {
    private val settings = assistantSettings(context)

    fun ask(screenText: String, messages: List<String>, previousQuestion: String): AssistantAnswer {
        val base = settings.getString("apiUrl", "http://10.0.2.2:8000")!!.trimEnd('/')
        val url = URL("$base/checker/assistant")
        if (url.protocol !in setOf("https", "http") || url.userInfo != null) {
            throw AssistantRequestException("Invalid assistant API address.")
        }
        val connection = url.openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 8_000
            connection.readTimeout = 45_000
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("X-Demo-User", settings.getString("demoUser", "36")!!)
            val request = JSONObject()
                .put("screen_text", screenText)
                .put("messages", JSONArray(messages))
                .put("previous_question", previousQuestion)
            connection.outputStream.use { it.write(request.toString().toByteArray(Charsets.UTF_8)) }
            when (connection.responseCode) {
                200 -> Unit
                401, 403 -> throw AssistantRequestException("The API did not accept the configured demo account.")
                429 -> throw AssistantRequestException("Too many checks. Wait a minute and try again.")
                else -> throw AssistantRequestException("Assistant request failed (HTTP ${connection.responseCode}).")
            }
            val reply = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
            val status = when (reply.getString("verdict")) {
                "reported_scam" -> "Matches a reported indicator"
                "suspicious" -> "Suspicious signs detected"
                else -> "No matching warning found"
            }
            val reasons = reply.getJSONArray("reasons")
            val warnings = if (reply.getString("verdict") == "safe") "" else
                (0 until minOf(reasons.length(), 4)).joinToString("\n") { "• ${reasons.getString(it)}" }
            val question = reply.getString("question")
            val text = listOf(status, warnings, reply.getString("guidance"), question)
                .filter { it.isNotBlank() }.joinToString("\n\n")
            return AssistantAnswer(text, question)
        } finally {
            connection.disconnect()
        }
    }
}

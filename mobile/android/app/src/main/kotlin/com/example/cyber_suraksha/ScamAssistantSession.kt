package com.example.cyber_suraksha

import android.app.assist.AssistContent
import android.app.assist.AssistStructure
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.service.voice.VoiceInteractionSession
import android.text.InputFilter
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.util.concurrent.Executors
import java.util.concurrent.Future

internal class ScamAssistantSession(private val appContext: Context) : VoiceInteractionSession(appContext) {
    private val api = ScamAssistantApi(appContext)
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val recognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }
    private var ocrStarted = false
    private var visible = false
    private var generation = 0
    private var pending: Future<*>? = null
    private val messages = mutableListOf<String>()
    private var previousQuestion = ""
    private lateinit var transcript: LinearLayout
    private lateinit var scroll: ScrollView
    private lateinit var preview: EditText
    private lateinit var includeScreen: CheckBox
    private lateinit var screenStatus: TextView
    private lateinit var input: EditText
    private lateinit var send: Button

    override fun onCreateContentView(): View {
        val ui = ContextThemeWrapper(layoutInflater.context, android.R.style.Theme_Material_Light_NoActionBar)
        val root = FrameLayout(ui).apply {
            setBackgroundColor(0x66000000)
            setOnClickListener { hide() }
        }
        val panel = LinearLayout(ui).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(10), dp(16), dp(12))
            background = GradientDrawable().apply {
                setColor(Color.rgb(237, 241, 255))
                cornerRadius = dp(20).toFloat()
            }
            isClickable = true
        }
        root.addView(panel, FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.BOTTOM))

        val header = LinearLayout(ui).apply { gravity = Gravity.CENTER_VERTICAL }
        header.addView(TextView(ui).apply {
            text = "Cyber Suraksha"
            setTextColor(Color.rgb(40, 48, 115))
            textSize = 22f
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        header.addView(Button(ui).apply {
            text = "Close"
            setOnClickListener { hide() }
        })
        panel.addView(header)

        transcript = LinearLayout(ui).apply { orientation = LinearLayout.VERTICAL }
        scroll = ScrollView(ui).apply { addView(transcript) }
        panel.addView(scroll, LinearLayout.LayoutParams(MATCH_PARENT, dp(132)))
        screenStatus = TextView(ui)
        panel.addView(screenStatus)
        includeScreen = CheckBox(ui).apply {
            text = "Include reviewed screen text"
            isEnabled = false
        }
        panel.addView(includeScreen)
        preview = EditText(ui).apply {
            hint = "Review and remove private details before sharing"
            setSingleLine(false)
            maxLines = 2
            imeOptions = EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
            isSaveEnabled = false
            filters = arrayOf(InputFilter.LengthFilter(MAX_SCREEN))
            visibility = View.GONE
        }
        panel.addView(preview, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        includeScreen.setOnCheckedChangeListener { _, checked ->
            preview.visibility = if (checked) View.VISIBLE else View.GONE
        }

        val chat = LinearLayout(ui).apply { gravity = Gravity.CENTER_VERTICAL }
        input = EditText(ui).apply {
            hint = "Ask about a possible scam"
            setSingleLine()
            imeOptions = EditorInfo.IME_ACTION_SEND or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
            isSaveEnabled = false
            filters = arrayOf(InputFilter.LengthFilter(1000))
            setOnEditorActionListener { _, actionId, _ ->
                if (actionId == EditorInfo.IME_ACTION_SEND) {
                    submit()
                    true
                } else false
            }
        }
        chat.addView(input, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        send = Button(ui).apply {
            text = "Send"
            setOnClickListener { submit() }
        }
        chat.addView(send)
        panel.addView(chat)
        panel.isFocusableInTouchMode = true
        panel.requestFocus()
        return root
    }

    override fun onShow(args: Bundle?, showFlags: Int) {
        super.onShow(args, showFlags)
        window?.window?.apply {
            addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            setSoftInputMode(
                WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or
                    WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN,
            )
        }
        reset()
        visible = true
        if (::transcript.isInitialized) {
            addMessage("Assistant", "What would you like to check? Screen text is shared only if you include it and tap Send.")
            screenStatus.text = if (showFlags and (SHOW_WITH_ASSIST or SHOW_WITH_SCREENSHOT) != 0) {
                "Looking for available screen text…"
            } else {
                "Describe or paste the suspicious content to check it."
            }
            val current = generation
            main.postDelayed({
                if (visible && generation == current && preview.text.isEmpty()) {
                    screenStatus.text = "Screen text unavailable. You can describe or paste it."
                }
            }, 2500)
        }
    }

    override fun onHandleAssist(state: AssistState) {
        if (state.isFocused) loadStructure(state.assistStructure)
    }

    @Suppress("DEPRECATION")
    override fun onHandleAssist(data: Bundle?, structure: AssistStructure?, content: AssistContent?) {
        loadStructure(structure)
    }

    override fun onHandleScreenshot(screenshot: Bitmap?) {
        if (!visible || screenshot == null) return
        val current = generation
        ocrStarted = true
        recognizer.process(InputImage.fromBitmap(screenshot, 0))
            .addOnSuccessListener { result ->
                if (visible && generation == current && !includeScreen.isChecked && result.text.isNotBlank()) {
                    val combined = (result.text.lineSequence() + preview.text.lineSequence())
                        .map { it.trim() }.filter { it.isNotEmpty() }.distinct().joinToString("\n")
                    offerScreenText(combined.take(MAX_SCREEN))
                }
            }
    }

    private fun loadStructure(structure: AssistStructure?) {
        if (!visible || structure == null || !::preview.isInitialized || preview.text.isNotEmpty()) return
        val text = linkedSetOf<String>()
        val stack = ArrayDeque<AssistStructure.ViewNode>()
        var size = 0
        var inspected = 0
        try {
            for (index in 0 until minOf(structure.windowNodeCount, 10)) {
                stack.addLast(structure.getWindowNodeAt(index).rootViewNode)
            }
            while (stack.isNotEmpty() && inspected++ < 1000 && size < MAX_SCREEN) {
                val node = stack.removeLast()
                if (node.visibility != View.VISIBLE || node.isAssistBlocked || node.inputType != 0) continue
                val chunk = node.text?.toString()?.trim()?.take(MAX_SCREEN - size).orEmpty()
                if (chunk.isNotBlank() && text.add(chunk)) size += chunk.length + 1
                for (index in minOf(node.childCount, 1000 - inspected - stack.size) - 1 downTo 0) {
                    stack.addLast(node.getChildAt(index))
                }
            }
        } catch (_: RuntimeException) {
            return
        }
        offerScreenText(text.joinToString("\n").take(MAX_SCREEN))
    }

    private fun offerScreenText(text: String) {
        if (text.isBlank() || !::preview.isInitialized) return
        preview.setText(text)
        includeScreen.isEnabled = pending == null
        screenStatus.text = "Screen text available to review."
    }

    private fun submit() {
        val message = input.text.toString().trim()
        if (pending != null || message.isEmpty()) {
            if (message.isEmpty()) input.error = "Enter a message."
            return
        }
        val screenText = if (includeScreen.isChecked) preview.text.toString().trim() else ""
        val history = (messages + message).takeLast(5)
        val question = previousQuestion
        val current = generation
        input.setText("")
        setSending(true)
        pending = worker.submit {
            val reply = runCatching { api.ask(screenText, history, question) }
            main.post {
                if (!visible || generation != current) return@post
                pending = null
                setSending(false)
                reply.onSuccess { response ->
                    messages.clear()
                    messages.addAll(history)
                    addMessage("You", message)
                    previousQuestion = response.question
                    addMessage("Assistant", response.text)
                }.onFailure { error ->
                    input.setText(message)
                    val detail = if (error is AssistantRequestException) {
                        error.message
                    } else {
                        "Could not get an answer. Check the API connection and try again."
                    }
                    addMessage("Assistant", detail.orEmpty())
                }
            }
        }
    }

    private fun addMessage(author: String, message: String) {
        transcript.addView(TextView(transcript.context).apply {
            text = "$author\n$message"
            setTextColor(Color.rgb(21, 35, 59))
            setTextIsSelectable(true)
            textSize = 15f
            setPadding(0, dp(4), 0, dp(10))
        })
        scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
    }

    private fun setSending(sending: Boolean) {
        send.isEnabled = !sending
        send.text = if (sending) "Checking…" else "Send"
        input.isEnabled = !sending
        includeScreen.isEnabled = !sending && preview.text.isNotEmpty()
        preview.isEnabled = !sending
    }

    private fun reset() {
        generation++
        pending?.cancel(true)
        pending = null
        messages.clear()
        previousQuestion = ""
        if (!::transcript.isInitialized) return
        transcript.removeAllViews()
        preview.setText("")
        input.setText("")
        includeScreen.isChecked = false
        setSending(false)
    }

    override fun onHide() {
        visible = false
        reset()
        super.onHide()
    }

    override fun onDestroy() {
        visible = false
        reset()
        worker.shutdownNow()
        if (ocrStarted) recognizer.close()
        super.onDestroy()
    }

    private fun dp(value: Int): Int = (value * appContext.resources.displayMetrics.density + 0.5f).toInt()

    private companion object {
        const val MAX_SCREEN = 2900
    }
}

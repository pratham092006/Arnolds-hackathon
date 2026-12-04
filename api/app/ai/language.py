"""Which language the user wrote in, and which one to answer in. Deterministic: small models
do not reliably follow "reply in the user's language", so the prompt names it explicitly."""

import re

# First matching Unicode block wins; Devanagari is split into Hindi/Marathi below.
_SCRIPTS = [
    ("bn", "ঀ-৿"), ("pa", "਀-੿"), ("gu", "઀-૿"),
    ("or", "଀-୿"), ("ta", "஀-௿"), ("te", "ఀ-౿"),
    ("kn", "ಀ-೿"), ("ml", "ഀ-ൿ"),
]
_DEVANAGARI = re.compile("[ऀ-ॿ]")
_WORD = re.compile(r"[\wऀ-ॿ]+")

_MARATHI = {"आहे", "आहेत", "मला", "मी", "तुम्ही", "च्या", "मध्ये", "नाही", "नाहीत", "काय",
            "आणि", "केले", "झाले", "आता", "उद्या", "होतो", "होती", "माझे", "माझा", "माझ्या"}
_HINDI = {"है", "हैं", "नहीं", "मुझे", "मेरे", "मेरा", "था", "थी", "थे", "को", "से", "कि",
          "ने", "और", "क्या", "हुआ", "गया", "दिया", "आपका", "बोले"}
# Hindi typed in Latin letters ("Hinglish").
_HINGLISH = {"hai", "mera", "mere", "mujhe", "maine", "nahi", "kiya", "karne", "karo", "paise",
             "pe", "mila", "gaya", "diya", "liya", "bola", "raha", "rahe", "hua", "kya", "aur",
             "wala", "phir", "pehle", "ke", "ki", "ka", "se", "ab", "bhej", "bheja", "diye",
             "karu", "karun", "kaise", "kyu", "kyun", "bata", "batao", "hoga", "gaye", "gayi",
             "paisa", "tha", "thi", "haan", "mujhse", "meri", "apna", "abhi", "kuch"}

NAMES = {"en": "English", "hi": "Hindi", "mr": "Marathi"}


def detect(text: str) -> tuple[str, bool]:
    """Return (ISO 639-1 code, written_in_latin_letters)."""
    for code, block in _SCRIPTS:
        if re.search(f"[{block}]", text):
            return code, False
    words = _WORD.findall(text.lower())
    if _DEVANAGARI.search(text):
        mr = sum(w in _MARATHI for w in words) + text.count("ळ")
        hi = sum(w in _HINDI for w in words)
        return ("mr" if mr > hi else "hi"), False
    if sum(w in _HINGLISH for w in words) >= 3:
        return "hi", True
    return "en", True


def reply_instruction(text: str) -> str:
    """A prompt line naming the language for user-facing text: Hindi, Marathi, else English."""
    code, latin = detect(text)
    if code == "hi" and latin:
        return "Hindi written in Latin letters (Hinglish), the way the user wrote"
    return NAMES.get(code, "English")

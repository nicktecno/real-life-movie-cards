"""Testes unitários para o extrator de legendas e parser de flashcards do Gemini."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from gemini_browser import parse_and_validate_flashcards
from youtube_extractor import (
    condense_transcript,
    extract_movie_title,
    parse_json3_transcript,
    parse_vtt_transcript,
)


class TestYouTubeExtractor(unittest.TestCase):
    def test_extract_movie_title_patterns(self) -> None:
        self.assertEqual(
            extract_movie_title('Learn English With Movies | "Notting Hill" with Julia Roberts'),
            "Notting Hill",
        )
        self.assertEqual(
            extract_movie_title("Learn English with SPIDER-MAN — No Way Home"),
            "SPIDER-MAN — No Way Home",
        )
        self.assertEqual(
            extract_movie_title("Learn English With Pirates Of The Caribbean"),
            "Pirates Of The Caribbean",
        )

    def test_parse_json3_and_condense(self) -> None:
        sample = {
            "events": [
                {"tStartMs": 80, "segs": [{"utf8": "Let's do this."}]},
                {"tStartMs": 700, "segs": [{"utf8": "\n"}]},
                {"tStartMs": 4500, "segs": [{"utf8": "You are pulling your punches."}]},
                {"tStartMs": 18000, "segs": [{"utf8": "That means holding back."}]},
            ]
        }
        segments = parse_json3_transcript(sample)
        self.assertEqual(len(segments), 3)
        condensed = condense_transcript(segments)
        self.assertIn("[00:00]", condensed)
        self.assertIn("[00:18]", condensed)
        self.assertIn("pulling your punches", condensed)

    def test_parse_vtt(self) -> None:
        vtt = """WEBVTT

00:01:05.120 --> 00:01:08.500
With great power comes great responsibility.

00:01:10.000 --> 00:01:13.000
Let's break down this expression.
"""
        segments = parse_vtt_transcript(vtt)
        self.assertEqual(len(segments), 2)
        self.assertEqual(segments[0][0], 65)
        self.assertIn("great power", segments[0][1])


class TestGeminiFlashcardParser(unittest.TestCase):
    def test_parse_fenced_json_and_auto_cloze(self) -> None:
        raw = """Claro! Aqui estão os flashcards:
```json
[
  {
    "expression": "pull your punches",
    "category": "idiom",
    "meaning_en": "To hold back or avoid using full force or criticism",
    "meaning_pt": "Pegar leve / segurar a força ou as palavras",
    "example_sentence": "Stop pulling your punches and tell me the truth.",
    "cloze_sentence": "Stop ___ and tell me the truth.",
    "cloze_answer": "pulling your punches",
    "pronunciation_note": "O 'g' em pulling geralmente some na fala rápida (pullin').",
    "clip_start_sec": "04:12",
    "clip_end_sec": "04:20",
    "explanation_start_sec": "04:30",
  },
  {
    "expression": "going through",
    "category": "phrasal_verb",
    "meaning_en": "Experiencing a difficult situation",
    "meaning_pt": "Passando por (uma fase difícil)",
    "example_sentence": "I know you are going through a lot right now.",
    "cloze_sentence": "I know you are going through a lot right now.",
    "cloze_answer": "going through",
    "pronunciation_note": "Som de 'th' com a língua entre os dentes em through.",
    "clip_start_sec": 300,
    "clip_end_sec": 301,
    "explanation_start_sec": null
  }
]
```"""
        cards = parse_and_validate_flashcards(raw, max_duration_sec=1200)
        self.assertEqual(len(cards), 2)
        self.assertEqual(cards[0]["clip_start_sec"], 252)
        self.assertEqual(cards[0]["clip_end_sec"], 260)
        self.assertEqual(cards[0]["explanation_start_sec"], 270)
        # Auto-cloze quando faltou "___"
        self.assertEqual(cards[1]["cloze_sentence"], "I know you are ___ a lot right now.")
        # Duração mínima de clipe garantida
        self.assertGreaterEqual(cards[1]["clip_end_sec"] - cards[1]["clip_start_sec"], 4)


if __name__ == "__main__":
    unittest.main()

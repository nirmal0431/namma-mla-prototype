#!/usr/bin/env python3
"""
Tamil ASR bake-off runner + scorer.

Usage:
    pip install requests jiwer python-dotenv
    cp .env.example .env      # fill in the keys you have
    python run_bakeoff.py --providers bhashini sarvam whisper google
    python run_bakeoff.py --score-only          # recompute metrics without re-calling APIs

Layout expected:
    bakeoff/
      audio/001.ogg, 002.ogg, ...
      ground_truth.csv        # clip_id,bucket,transcript
      results/                # written by this script

Notes:
  - Provider adapters are deliberately thin and WILL need adjusting. API shapes
    change; verify each against current provider docs before trusting output.
  - Nothing here sends data anywhere except the ASR providers you enable.
"""

import argparse
import csv
import json
import os
import random
import re
import statistics
import sys
import time
import unicodedata
from pathlib import Path

try:
    import requests
except ImportError:
    sys.exit("pip install requests jiwer python-dotenv")

try:
    from jiwer import wer as jiwer_wer, cer as jiwer_cer
except ImportError:
    sys.exit("pip install jiwer")

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

ROOT = Path(__file__).parent / "bakeoff"
AUDIO = ROOT / "audio"
RESULTS = ROOT / "results"
GT_FILE = ROOT / "ground_truth.csv"

TIMEOUT = 60


# ---------------------------------------------------------------- normalise

def normalise(text: str) -> str:
    """Normalise Tamil text for fair comparison.

    Unicode NFC (Tamil has multiple valid encodings for the same grapheme),
    strip punctuation, collapse whitespace, lowercase Latin characters.
    Without NFC normalisation you will score identical strings as different.
    """
    if not text:
        return ""
    text = unicodedata.normalize("NFC", text)
    text = re.sub(r"[.,!?;:'\"()\[\]{}\-–—…]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip().lower()


# ---------------------------------------------------------------- providers
# Each returns: (transcript: str, confidence: float|None)
# Adjust these against current provider docs.

def asr_bhashini(path: Path):
    """Bhashini / AI4Bharat. Pipeline API — verify endpoint and payload shape."""
    key = os.getenv("BHASHINI_API_KEY")
    url = os.getenv("BHASHINI_ASR_URL")
    if not (key and url):
        raise RuntimeError("BHASHINI_API_KEY / BHASHINI_ASR_URL not set")

    import base64
    audio_b64 = base64.b64encode(path.read_bytes()).decode()

    payload = {
        "pipelineTasks": [{
            "taskType": "asr",
            "config": {"language": {"sourceLanguage": "ta"},
                       "serviceId": os.getenv("BHASHINI_SERVICE_ID", ""),
                       "audioFormat": "wav",
                       "samplingRate": 16000},
        }],
        "inputData": {"audio": [{"audioContent": audio_b64}]},
    }
    r = requests.post(url, json=payload,
                      headers={"Authorization": key,
                               "Content-Type": "application/json"},
                      timeout=TIMEOUT)
    r.raise_for_status()
    data = r.json()
    txt = data["pipelineResponse"][0]["output"][0]["source"]
    return txt, None          # Bhashini typically returns no confidence


def asr_sarvam(path: Path):
    key = os.getenv("SARVAM_API_KEY")
    if not key:
        raise RuntimeError("SARVAM_API_KEY not set")
    url = os.getenv("SARVAM_ASR_URL", "https://api.sarvam.ai/speech-to-text")
    with path.open("rb") as fh:
        r = requests.post(
            url,
            headers={"api-subscription-key": key},
            files={"file": (path.name, fh, "audio/ogg")},
            data={"language_code": "ta-IN", "model": os.getenv("SARVAM_MODEL", "saarika:v2")},
            timeout=TIMEOUT,
        )
    r.raise_for_status()
    data = r.json()
    return data.get("transcript", ""), data.get("confidence")


def asr_whisper(path: Path):
    key = os.getenv("OPENAI_API_KEY")
    if not key:
        raise RuntimeError("OPENAI_API_KEY not set")
    with path.open("rb") as fh:
        r = requests.post(
            "https://api.openai.com/v1/audio/transcriptions",
            headers={"Authorization": f"Bearer {key}"},
            files={"file": (path.name, fh, "audio/ogg")},
            data={"model": os.getenv("WHISPER_MODEL", "whisper-1"), "language": "ta"},
            timeout=TIMEOUT,
        )
    r.raise_for_status()
    return r.json().get("text", ""), None


def asr_google(path: Path):
    """Google STT v1 recognize. Needs base64 + correct encoding for your files."""
    key = os.getenv("GOOGLE_API_KEY")
    if not key:
        raise RuntimeError("GOOGLE_API_KEY not set")
    import base64
    audio_b64 = base64.b64encode(path.read_bytes()).decode()
    r = requests.post(
        f"https://speech.googleapis.com/v1/speech:recognize?key={key}",
        json={
            "config": {
                "languageCode": "ta-IN",
                "encoding": os.getenv("GOOGLE_ENCODING", "OGG_OPUS"),
                "sampleRateHertz": int(os.getenv("GOOGLE_SAMPLE_RATE", "16000")),
                "enableAutomaticPunctuation": False,
            },
            "audio": {"content": audio_b64},
        },
        timeout=TIMEOUT,
    )
    r.raise_for_status()
    data = r.json()
    results = data.get("results", [])
    if not results:
        return "", None
    alt = results[0]["alternatives"][0]
    return alt.get("transcript", ""), alt.get("confidence")


PROVIDERS = {
    "bhashini": asr_bhashini,
    "sarvam": asr_sarvam,
    "whisper": asr_whisper,
    "google": asr_google,
}


# ---------------------------------------------------------------- run

def load_ground_truth():
    if not GT_FILE.exists():
        sys.exit(f"Missing {GT_FILE}. See the protocol doc for the format.")
    with GT_FILE.open(encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    if len(rows) < 25:
        print(f"WARNING: only {len(rows)} clips. Below ~25 the numbers are noise.\n")
    return rows


def find_audio(clip_id):
    for ext in (".ogg", ".opus", ".wav", ".mp3", ".m4a"):
        p = AUDIO / f"{clip_id}{ext}"
        if p.exists():
            return p
    return None


def run(providers):
    gt = load_ground_truth()
    RESULTS.mkdir(parents=True, exist_ok=True)
    out = []

    for row in gt:
        clip_id = row["clip_id"].strip()
        path = find_audio(clip_id)
        if not path:
            print(f"  !! no audio for {clip_id}, skipping")
            continue

        for name in providers:
            fn = PROVIDERS[name]
            t0 = time.time()
            try:
                transcript, conf = fn(path)
                err = ""
            except Exception as e:                      # noqa: BLE001
                transcript, conf, err = "", None, str(e)[:200]
            latency = round(time.time() - t0, 2)

            ref, hyp = normalise(row["transcript"]), normalise(transcript)
            if ref and hyp:
                w = round(jiwer_wer(ref, hyp), 4)
                c = round(jiwer_cer(ref, hyp), 4)
            else:
                w = c = 1.0 if ref else None

            out.append({
                "clip_id": clip_id,
                "bucket": row.get("bucket", ""),
                "provider": name,
                "reference": row["transcript"],
                "hypothesis": transcript,
                "wer": w,
                "cer": c,
                "confidence": conf,
                "latency_s": latency,
                "error": err,
            })
            flag = "ERR" if err else f"WER {w:.2f}"
            print(f"  {clip_id:>4} {name:<9} {flag}  {latency:>5.1f}s")

    raw = RESULTS / "raw.csv"
    with raw.open("w", newline="", encoding="utf-8") as fh:
        wtr = csv.DictWriter(fh, fieldnames=list(out[0].keys()))
        wtr.writeheader()
        wtr.writerows(out)
    print(f"\nWrote {raw}")
    return out


def summarise(rows):
    """Aggregate by provider and by provider x bucket."""
    def agg(subset):
        wers = [r["wer"] for r in subset if r["wer"] is not None and not r["error"]]
        cers = [r["cer"] for r in subset if r["cer"] is not None and not r["error"]]
        lats = [r["latency_s"] for r in subset if not r["error"]]
        if not wers:
            return None
        lats_sorted = sorted(lats)
        if lats_sorted:
            # ceil-based index so small samples report the true tail,
            # not an under-estimate. n=2 -> index 1 (the max), not 0.
            import math
            idx = min(len(lats_sorted) - 1,
                      max(0, math.ceil(len(lats_sorted) * 0.95) - 1))
            p95 = lats_sorted[idx]
        else:
            p95 = None
        return {
            "n": len(wers),
            "wer_mean": round(statistics.mean(wers), 4),
            "wer_median": round(statistics.median(wers), 4),
            "cer_mean": round(statistics.mean(cers), 4) if cers else None,
            "latency_p50": round(statistics.median(lats), 2) if lats else None,
            "latency_p95": p95,
            "errors": sum(1 for r in subset if r["error"]),
        }

    providers = sorted({r["provider"] for r in rows})
    buckets = sorted({r["bucket"] for r in rows})
    summary = []

    for p in providers:
        s = agg([r for r in rows if r["provider"] == p])
        if s:
            summary.append({"provider": p, "bucket": "ALL", **s})
        for b in buckets:
            s = agg([r for r in rows if r["provider"] == p and r["bucket"] == b])
            if s:
                summary.append({"provider": p, "bucket": b, **s})

    path = RESULTS / "summary.csv"
    with path.open("w", newline="", encoding="utf-8") as fh:
        wtr = csv.DictWriter(fh, fieldnames=list(summary[0].keys()))
        wtr.writeheader()
        wtr.writerows(summary)

    print(f"Wrote {path}\n")
    print(f"{'provider':<10} {'bucket':<20} {'n':>3} {'WER':>7} {'CER':>7} {'p95':>7}")
    print("-" * 60)
    for s in summary:
        print(f"{s['provider']:<10} {s['bucket']:<20} {s['n']:>3} "
              f"{s['wer_mean']:>7.3f} "
              f"{(s['cer_mean'] if s['cer_mean'] is not None else 0):>7.3f} "
              f"{(s['latency_p95'] or 0):>7.1f}")

    print("\nREMINDER: WER is not the decision metric. Score intent_review.csv by hand.")


def make_intent_form(rows):
    """Blind form for manual intent scoring. Provider hidden, order shuffled."""
    items = [r for r in rows if not r["error"]]
    random.shuffle(items)
    path = RESULTS / "intent_review.csv"
    with path.open("w", newline="", encoding="utf-8") as fh:
        wtr = csv.writer(fh)
        wtr.writerow(["review_id", "clip_id", "hypothesis",
                      "intent_preserved_0_or_1", "_provider_hidden"])
        for i, r in enumerate(items, 1):
            wtr.writerow([i, r["clip_id"], r["hypothesis"], "", r["provider"]])
    print(f"\nWrote {path}")
    print("Score column 4 as 0 or 1: reading ONLY the transcript, can you tell")
    print("what the complaint is and roughly where? Do not look at column 5.")


def score_intent():
    path = RESULTS / "intent_review.csv"
    if not path.exists():
        sys.exit("No intent_review.csv — run the bake-off first.")
    with path.open(encoding="utf-8") as fh:
        rows = [r for r in csv.DictReader(fh)
                if r["intent_preserved_0_or_1"].strip() in ("0", "1")]
    if not rows:
        sys.exit("intent_review.csv has no scores filled in yet.")

    by_provider = {}
    for r in rows:
        by_provider.setdefault(r["_provider_hidden"], []).append(
            int(r["intent_preserved_0_or_1"]))

    print(f"\nIntent preservation ({len(rows)} scored)")
    print("-" * 40)
    for p, scores in sorted(by_provider.items()):
        rate = sum(scores) / len(scores)
        verdict = "PASS" if rate >= 0.85 else ("MARGINAL" if rate >= 0.70 else "FAIL")
        print(f"{p:<10} {rate:>6.1%}  n={len(scores):<3} {verdict}")
    print("\n>=85% = viable. 70-85% = usable with heavy needs_review.")
    print("<70%  = do not ship voice-first. See protocol Step 5.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--providers", nargs="+", default=["bhashini", "sarvam", "whisper"],
                    choices=list(PROVIDERS))
    ap.add_argument("--score-only", action="store_true",
                    help="recompute from existing raw.csv without calling APIs")
    ap.add_argument("--intent", action="store_true",
                    help="tally the hand-scored intent_review.csv")
    args = ap.parse_args()

    if args.intent:
        score_intent()
        return

    if args.score_only:
        raw = RESULTS / "raw.csv"
        if not raw.exists():
            sys.exit("No raw.csv to score.")
        with raw.open(encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
        for r in rows:
            for k in ("wer", "cer", "latency_s"):
                r[k] = float(r[k]) if r[k] else None
        summarise(rows)
        return

    print(f"Running: {', '.join(args.providers)}\n")
    rows = run(args.providers)
    summarise(rows)
    make_intent_form(rows)


if __name__ == "__main__":
    main()

# /// script
# requires-python = "==3.12.*"
# dependencies = [
#   "kokoro==0.9.4",
#   "en-core-web-sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl",
#   "huggingface-hub",
#   "numpy",
#   "torch",
# ]
#
# [tool.uv.sources]
# torch = { index = "pytorch-cpu", marker = "sys_platform != 'darwin'" }
#
# [[tool.uv.index]]
# name = "pytorch-cpu"
# url = "https://download.pytorch.org/whl/cpu"
# explicit = true
# ///
"""Speak text with Kokoro-82M and report when each token is spoken.

Run by src/authoring/server/Kokoro.ts as `uv run --script --frozen scripts/kokoro/speak.py <out.wav>`.
Reads {"voice": "af_heart", "segments": [{"text": "...", "pauseAfter": 0.0}]} from stdin, writes a 24 kHz
mono WAV, and prints {"segments": [{"tokens": [{"text", "start", "end"}]}]} with times in seconds.

After editing the dependencies above, run `uv lock --script scripts/kokoro/speak.py`.
"""

import contextlib
import json
import sys
import warnings
import wave

warnings.filterwarnings("ignore")

REPO = "hexgrad/Kokoro-82M"
# A pinned commit: every machine gets the same weights, and once cached no network access is needed.
REVISION = "f3ff3571791e39611d31c381e3a41a3af07b4987"
SAMPLE_RATE = 24000


def speak(request: dict, output: str) -> dict:
    import numpy as np
    import torch
    from huggingface_hub import hf_hub_download
    from kokoro import KModel, KPipeline

    def fetch(name: str) -> str:
        return hf_hub_download(REPO, name, revision=REVISION)

    voice = request["voice"]
    model = KModel(repo_id=REPO, config=fetch("config.json"), model=fetch(KModel.MODEL_NAMES[REPO])).eval()
    # The first letter of a voice is its language: "a" American or "b" British English.
    pipeline = KPipeline(lang_code=voice[0], repo_id=REPO, model=model)
    style = torch.load(fetch(f"voices/{voice}.pt"), weights_only=True)

    parts: list = []
    samples = 0
    segments = []
    for segment in request["segments"]:
        tokens = []
        # One segment yields several results only when it exceeds the model's 510-phoneme limit.
        for result in pipeline(segment["text"], voice=style, split_pattern=None):
            if result.audio is None:
                continue
            offset = samples / SAMPLE_RATE
            for token in result.tokens:
                timed = token.start_ts is not None and token.end_ts is not None
                tokens.append(
                    {
                        "text": token.text,
                        "start": offset + token.start_ts if timed else None,
                        "end": offset + token.end_ts if timed else None,
                    }
                )
            audio = result.audio.numpy()
            parts.append(audio)
            samples += len(audio)
        segments.append({"tokens": tokens})
        pause = np.zeros(round(segment["pauseAfter"] * SAMPLE_RATE), dtype=np.float32)
        parts.append(pause)
        samples += len(pause)

    pcm = (np.clip(np.concatenate(parts), -1, 1) * 32767).astype("<i2")
    with wave.open(output, "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(SAMPLE_RATE)
        file.writeframes(pcm.tobytes())
    return {"segments": segments}


if __name__ == "__main__":
    try:
        # Libraries may print; stdout carries only the result.
        with contextlib.redirect_stdout(sys.stderr):
            spoken = speak(json.load(sys.stdin), sys.argv[1])
    except Exception as error:
        sys.exit(f"error: {type(error).__name__}: {error}")
    print(json.dumps(spoken))

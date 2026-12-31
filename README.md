# HushVoice

HushVoice gives a voice back to people who lost their voice box.

A laryngectomy removes the voice box, usually after throat cancer. HushVoice lets someone who lost their voice box speak again in their own voice, without making a sound: webcam lip reading and 4-channel EMG decode silent mouthing into words, and a cloned voice speaks them on a phone call.

Real-time silent-speech pipeline: webcam lip reading, 4-channel EMG, a conversational language-model service, live captions, voice synthesis, and a phone-call service.

## Demo video

[![Watch the HushVoice demo](https://img.youtube.com/vi/sW5tVt8Y3b8/maxresdefault.jpg)](https://youtu.be/sW5tVt8Y3b8)

[Watch the HushVoice demo on YouTube](https://youtu.be/sW5tVt8Y3b8) — a recorded walkthrough of the interactive showcase.

## Interactive showcase

Live showcase: **https://hushvoice-rosy.vercel.app/** (standalone demo: `/demo/`). It needs no API keys, camera, rig, or model files, and clearly labels the call as simulated sample data with a fictional phone number.

`site/` is the static, Vercel-ready showcase that replays the scripted dashboard demo in the browser, so the call flow can be seen without the live stack.

```bash
python -m http.server 4173 --directory site   # then open http://127.0.0.1:4173
```

`vercel.json` points the deployment at `site/` with no build step and no environment variables.

### Try the dashboard locally (no keys, camera, or models)

Once `venv-call` is installed (below), the real dashboard UI can be driven by the scripted demo feed on the bus, with no hardware or API keys:

```bash
"$RECLAIM_WORKDIR/venv-call/bin/python" -m dashboard.server --port 8790    # terminal 1
"$RECLAIM_WORKDIR/venv-call/bin/python" -m dashboard.demo_feed           # terminal 2, while live parts are stopped
```

Open `http://127.0.0.1:8790`. The feed binds the normal producer endpoints (5555-5559); use private `RECLAIM_*_PUB` ports or stop any live pipeline first.

## Architecture

- `lipread/` reads lips and facial expression from the webcam (MediaPipe + Auto-AVSR), publishing `cam.tick` / `cam.final` / `cam.face`.
- `rig/` reads 4 EMG channels from an Arduino Uno, filters them and publishes `emg.raw`.
- `svr/` holds SVR-1, the EMG-to-text model, plus training and preprocessing code.
- `fusion/` combines camera, EMG and language-model hints in a joint search, locks words and publishes decoder messages.
- `claude_service/` predicts likely next words and repairs look-alike errors over the Claude API.
- `call/` runs the Twilio phone call: Cartesia Ink transcribes the caller, Cartesia Sonic speaks the locked words in a cloned voice.
- `dashboard/` displays the live call state over a websocket.
- `demo/` starts all parts in order; on Windows run `Launch HushVoice.bat` or `python -m demo.launch --check`.

## Stack

| Part | Implementation |
|---|---|
| Lip reading | `lipread/`, built on Auto-AVSR, MediaPipe FaceLandmarker |
| EMG | SVR-1 (PyTorch), BioAmp EXG Pill boards, Arduino Uno |
| Language-model assistance | Claude API |
| Voice and speech-to-text | Cartesia Sonic / Ink |
| Phone call | Twilio |
| Bus | ZeroMQ + msgpack on loopback |

## Run the live pipeline locally

The full live demo runs on your laptop, not on Vercel: webcam lip reading, the EMG rig, the fusion decoder, Claude, Cartesia and Twilio. It needs local hardware, model/data files, and paid API accounts. `python -m demo.launch --check` is the source of truth: every failed line names the fix.

### What you need

- An NVIDIA GPU and driver supported by the CUDA 13 builds of PyTorch 2.11 (the prototype used an RTX 5060 laptop); CPU-only/AMD GPUs are not covered by `lipread/setup.sh`.
- A webcam. For EMG mode: an Arduino Uno, four EMG channels on A0-A3 (sites 3, 2, 6, 1; see `rig/uno/uno.ino` and `recorder/README.md`), electrode pads, and the laptop running on battery whenever pads are on skin.
- `git`, `bash`, `curl`, `uv` (which can fetch Python 3.11 and 3.12), `cloudflared`, and KenLM's `lmplz`/`build_binary` if you build the language model yourself (plus a C++ toolchain; Visual Studio Build Tools on Windows for the `kenlm` package).
- Accounts and keys: Anthropic (`ANTHROPIC_API_KEY`), Cartesia (`CARTESIA_API_KEY` and a cloned voice id), Twilio (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_NUMBER` for a voice-capable number). All three services bill by usage.
- A phone that can call the Twilio number, and internet access for the tunnel.

### Work directory and environments

Keep every virtualenv, model and data file in one folder outside the repository, and point `RECLAIM_WORKDIR` at it in every shell. On Windows, run the bash blocks in Git Bash (`export RECLAIM_WORKDIR=/c/HushVoice-work` and replace `.../bin/python` with `.../Scripts/python.exe`); `Launch HushVoice.bat` reads the same `RECLAIM_WORKDIR`.

From the repository root:

```bash
export RECLAIM_WORKDIR="$HOME/HushVoice-work"    # set this again in every new shell
mkdir -p "$RECLAIM_WORKDIR"

# venv-call: phone call, Claude service, dashboard, launcher
uv venv --python 3.11 "$RECLAIM_WORKDIR/venv-call"
uv pip install --python "$RECLAIM_WORKDIR/venv-call/bin/python" -r requirements-call.txt

# venv-live: Lipflow checkout, Auto-AVSR/MediaPipe weights, CUDA 13 torch, camera deps
bash lipread/setup.sh

# venv-svr: fusion decoder, SVR-1 inference, rig publisher
uv venv --python 3.12 "$RECLAIM_WORKDIR/venv-svr"
uv pip install --python "$RECLAIM_WORKDIR/venv-svr/bin/python" torch==2.11.0 --index-url https://download.pytorch.org/whl/cu130
uv pip install --python "$RECLAIM_WORKDIR/venv-svr/bin/python" -r requirements-fusion.txt
```

`lipread/setup.sh` creates `venv-live` itself and downloads Lipflow at a pinned commit, Auto-AVSR weights, the subword LM, the SentencePiece model and FaceLandmarker into `$RECLAIM_WORKDIR/third_party/lipflow`. A failed optional HSEmotion download only warns and falls back to blendshape-based emotion. Check the camera environment:

```bash
"$RECLAIM_WORKDIR/venv-live/bin/python" -m pytest tests/lipread tests/bus -q
"$RECLAIM_WORKDIR/venv-live/bin/python" -m lipread.bench.laptop_check
```

`kenlm` builds from source; on Windows install Visual Studio C++ Build Tools first. Add `pytest` to `venv-svr` (`uv pip install --python "$RECLAIM_WORKDIR/venv-svr/bin/python" pytest`) to run its unit tests; `requirements-cluster.txt` is the separate GPU-cluster training environment.

### Keys and cloned voice

```bash
cp call/.env.example call/keys.env     # git-ignored; never commit it
```

Fill in all six values in `call/keys.env`. To create `CARTESIA_VOICE_ID` from a 10-60 s clean recording of the speaker's own voice (with their consent):

```bash
"$RECLAIM_WORKDIR/venv-call/bin/python" -m call.clone_voice speaker.wav --write
```

This clones the voice with Cartesia, writes its id into `call/keys.env`, and renders test lines. Standalone `call.server` also needs `PUBLIC_HOST` pointing at a tunnel to `PORT`; `demo.launch` opens its own tunnel and overrides `PUBLIC_HOST`. `demo.launch --no-claude` does not need `ANTHROPIC_API_KEY`.

### Models and data under `$RECLAIM_WORKDIR`

| Path | Needed for | How to supply |
|---|---|---|
| `third_party/lipflow/` and `third_party/lipflow/models/` | all live modes (camera needs the visual weights; every mode needs token units + SentencePiece) | `bash lipread/setup.sh` |
| `data/lm/conversational.binary` | all live modes (joint-search LM) | build below, or copy an existing build |
| `data/lexicon/cmudict.dict` | all live modes (look-alike lexicon) | download below |
| `checkpoints/W_s12_svr1_4ch/model.pt` | EMG mode only (`--no-emg` skips it) | **not included in this repo**; supply a trained checkpoint or retrain (below) |
| `data/fusion/params.json` | optional | fitted gate/lock model (`python -m fusion.offline fit-gate` / `fit-lock`); unfitted defaults run without it |
| `data/face_adapter/speaker.pth` | optional | camera face adapter trained on recordings (`python -m lipread.adapt`); without it the base model runs at about twice the word errors |
| `data/fusion/calibration.json` | optional, created at runtime | `demo.launch --calibrate 60` or `fusion.run --calibrate 60` after re-padding; otherwise the checkpoint's session gains are reused |
| `logs/cam_s3_test/` | `demo.launch --rehearse` only | a bus log of camera session 3 (`buslog.record` while replaying session 3) |

Download CMUdict and build the conversational LM (about 2 GB downloaded, then a 4-gram build needing roughly 8 GB RAM):

```bash
mkdir -p "$RECLAIM_WORKDIR/data/lexicon"
curl -fL -o "$RECLAIM_WORKDIR/data/lexicon/cmudict.dict" \
  https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict
"$RECLAIM_WORKDIR/venv-svr/bin/python" -m fusion.build_lm download
"$RECLAIM_WORKDIR/venv-svr/bin/python" -m fusion.build_lm corpus
KENLM_BIN=/path/to/kenlm/build/bin "$RECLAIM_WORKDIR/venv-svr/bin/python" -m fusion.build_lm build
```

`KENLM_BIN` is the folder holding `lmplz` and `build_binary` from [kpu/kenlm](https://github.com/kpu/kenlm) (easiest to build on Linux/macOS or WSL; on Windows point it at the folder with `lmplz.exe` and `build_binary.exe`).

**SVR-1 checkpoint for EMG mode.** The trained checkpoint is not shipped in this repository. Supply a causal-preprocessing SVR-1 checkpoint at `checkpoints/W_s12_svr1_4ch/model.pt` (fine-tuned on the wearer's own sessions 1-2; see `svr/finetune.py`), or retrain: record sessions 1-3 with `recorder/record.py` (`recorder/README.md`), pretrain SVR-1 on the Berkeley EMG dataset (`svr/train_svr1.py`; the scripts in `cluster/` are templates that refer to an external bucket, not a public download), then fine-tune:

```bash
"$RECLAIM_WORKDIR/venv-svr/bin/python" -m svr.finetune --name W_s12_svr1_4ch \
  --init-from checkpoints/SVR1_4ch/model.pt
```

Without this checkpoint, use `--no-emg`: lip reading, Claude, the cloned voice, the call and the dashboard still run; only the pads and SVR-1 are skipped.

### EMG rig (full mode only)

Flash `rig/uno/uno.ino` to the Arduino Uno (Arduino IDE: board Arduino Uno, correct port), then quit the IDE so it releases the serial port. Put the pads on with the laptop on battery (no USB isolator). Check signal quality before launching:

```bash
"$RECLAIM_WORKDIR/venv-svr/bin/python" rig/signal_check.py rig-signal.npz [COMx]
"$RECLAIM_WORKDIR/venv-svr/bin/python" rig/signal_report.py rig-signal.npz
```

### Pre-flight and start

```bash
"$RECLAIM_WORKDIR/venv-call/bin/python" -m demo.launch --check   # keys, envs, data files, ports, GPU, camera, Uno
"$RECLAIM_WORKDIR/venv-call/bin/python" -m demo.launch           # full: camera + EMG + Claude + call + dashboard
```

Useful flags:

- `--no-emg`: camera + Claude + call; no pads and no SVR-1 checkpoint (still needs camera models, LM, lexicon and keys).
- `--no-claude`: no Claude service and no `ANTHROPIC_API_KEY` needed.
- `--calibrate 60`: mouth sentences for 60 s at startup to refit EMG gains after re-padding.
- `--mode sms`: loud-room mode; the caller texts the Twilio number from the phone on the call instead of speaking.
- `--rehearse`: no camera or pads; replays `logs/cam_s3_test` when a call connects.
- `--cam N`, `--port COMx`, `--call-port`, `--dash-port`, `--no-browser`, `--no-webhook`.

On Windows, `Launch HushVoice.bat` runs the same launcher and passes flags through (e.g. `"Launch HushVoice.bat" --check --no-emg`). It looks for `venv-call` in `RECLAIM_WORKDIR`, the repo's parent, or the parent's parent.

The launcher starts a Cloudflare quick tunnel, points the Twilio number's voice and SMS webhooks at it, starts the call server, waits for the camera to warm up, starts the decoder and dashboard at `http://127.0.0.1:8790`, then prints a ready banner. Call the Twilio number from another phone and mouth silently: the caller hears the cloned voice and the dashboard shows the live call. Ctrl-C stops everything. Each run writes logs under `$RECLAIM_WORKDIR/logs/`. The tunnel URL is temporary, so the webhook is reset on every launch; `--no-webhook` leaves Twilio untouched.

### Tests

```bash
PY="$RECLAIM_WORKDIR/venv-call/bin/python"
"$PY" -m pytest tests/demo tests/test_buslog.py tests/test_call_bus.py tests/test_claude_service.py -q
"$PY" -m pytest tests/call -q
"$PY" -m pytest tests/dashboard -q -c tests/dashboard/pytest.ini

# venv-live (pytest installed by lipread/setup.sh)
"$RECLAIM_WORKDIR/venv-live/bin/python" -m pytest tests/lipread tests/bus -q

# venv-svr (install pytest there first)
"$RECLAIM_WORKDIR/venv-svr/bin/python" -m pytest tests/test_rig_publish.py -q
"$RECLAIM_WORKDIR/venv-svr/bin/python" -m tests.smoke_lm_units
```

Component details and flags are in `call/README.md`, `dashboard/README.md`, `lipread/README.md`, `recorder/README.md`, and `bus/schema.md`.

## Layout

| Folder | Contents |
|---|---|
| `bench/` | Benchmarks and frozen test splits |
| `bus/` | Bus wire format, endpoints, stub and listener |
| `buslog/` | Bus logger and replay |
| `call/` | Phone call service |
| `camera/` | Camera-only baselines |
| `claude_service/` | Claude prediction and repair service |
| `cluster/` | Cluster job scripts |
| `dashboard/` | Live dashboard |
| `demo/` | Launcher and run helpers |
| `docs/recording/` | Recording prompts |
| `fusion/` | Joint search, lock model, language model |
| `lipread/` | Live lip-reading engine |
| `recorder/` | Camera + EMG recorder |
| `rig/` | EMG firmware, reader, filters, signal check |
| `site/` | Static interactive showcase |
| `svr/` | SVR-1 model, training, fine-tuning, preprocessing |
| `tests/` | Tests |

## Notes

- This is a prototype, not a medical device.
- Demo recordings use healthy speakers; no patients take part in the demo.

## License

MIT. See [LICENSE](LICENSE).

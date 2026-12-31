# HushVoice

HushVoice gives a voice back to people who lost their voice box.

A laryngectomy removes the voice box, usually after throat cancer. HushVoice lets someone who lost their voice box speak again in their own voice, without making a sound: webcam lip reading and 4-channel EMG decode silent mouthing into words, and a cloned voice speaks them on a phone call.

Real-time silent-speech pipeline: webcam lip reading, 4-channel EMG, a conversational language-model service, live captions, voice synthesis, and a phone-call service.

## Interactive showcase

`site/` is a static, Vercel-ready showcase that replays the scripted dashboard demo in the browser, so the call flow can be seen without the camera, rig, GPU models, or API keys. It is clearly labelled as simulated sample data; the phone number shown is fictional.

```bash
python -m http.server 4173 --directory site   # then open http://127.0.0.1:4173
```

`vercel.json` points the deployment at `site/` with no build step and no environment variables. To regenerate the replay timeline from `dashboard/demo_feed.py`, run `python site/tools/build_demo_timeline.py`.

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

## Setup

Requirements are split by component: `requirements-call.txt`, `requirements-camera.txt`, `requirements-cluster.txt`, `requirements-fusion.txt`, plus `claude_service/requirements.txt`, `recorder/requirements.txt`, and `rig/requirements.txt`.

Data, checkpoints and virtual environments live outside the repository. Set `RECLAIM_WORKDIR` to that directory; otherwise code looks next to the repository.

```bash
python -m demo.launch --check        # pre-flight checks
python -m demo.launch                # start the full pipeline
```

See the README files in `call/`, `dashboard/`, `lipread/`, `recorder/`, and `bus/schema.md` for component details.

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
| `site/` | Static interactive showcase and replay timeline builder |
| `svr/` | SVR-1 model, training, fine-tuning, preprocessing |
| `tests/` | Tests |

## Notes

- This is a prototype, not a medical device.
- Demo recordings use healthy speakers; no patients take part in the demo.

## License

MIT. See [LICENSE](LICENSE).

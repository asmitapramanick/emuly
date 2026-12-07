# Third-party notices

Software that Emuly downloads into each phone. Emuly does not change it.

| Software | Version | License | Source | Why |
|---|---|---|---|---|
| eSpeak NG (`com.reecedunn.espeak`) | 1.52.0, F-Droid build 22, SHA-256 `0a7822fec54d7f7ae759ffedc9afeaa77f809587b171fb2101998787821ec790` | GPL-3.0-or-later | https://github.com/espeak-ng/espeak-ng, tarball https://f-droid.org/repo/com.reecedunn.espeak_22_src.tar.gz | Fallback speech engine for TalkBack (`docs/talkback-plan.md`). `phone/scripts/setup.sh` downloads it; a TalkBack on installs it only when Piper is not available |
| sherpa-onnx TTS engine (`com.k2fsa.sherpa.onnx.tts.engine`) with the Piper en_US LJSpeech medium voice | 1.12.22, x86_64, SHA-256 `c294f065d946003af69236bb5b137f9083b0751efb62175cf9f92be974119418` | Apache-2.0 (sherpa-onnx, Piper); voice trained on LJSpeech, public domain | https://github.com/k2-fsa/sherpa-onnx, APK https://huggingface.co/csukuangfj/sherpa-onnx-apk | Default speech engine for TalkBack. `phone/scripts/setup.sh` downloads it; the first TalkBack on installs it (`phone/runner/talkback-route.mjs`) |
| scrcpy server | 5.0.1 | Apache-2.0 | https://github.com/Genymobile/scrcpy | Screen video and input |

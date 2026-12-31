"""HushVoice call service: the Twilio phone call, Speaker's voice (Cartesia Sonic) and the caller's words (Ink).
How it flows (Mermaid): call/README.md.

Interfaces: bus topics voice.say, partner.text, cam.tick. Runs in venv-call (requirements-call.txt):

    venv-call/bin/python -m call.server                     # waits for calls (inbound) on PORT
    venv-call/bin/python -m call.server --dial +14155550142 # Speaker calls the caller
"""

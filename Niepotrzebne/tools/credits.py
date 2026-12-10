# Gzowo Land: print README credit lines for the Freesound recordings used in assets/audio
import json, os
W = os.path.join(os.path.dirname(__file__), '..', 'audio-work')
USED = {481903: 'placing furniture, room landing', 788643: 'light switch on, rotate tick', 440499: 'light switch off', 271010: 'camera shutter',
        164315: 'footsteps indoors', 521587: 'footsteps on grass', 652596: 'radio tuning', 574108: 'birds by day', 522299: 'crickets at night',
        81819: 'rain', 688841: 'winter wind', 621183: 'Lo-fi station', 852235: 'Lo-fi station', 629165: 'Lo-fi station',
        708776: 'Lo-fi station', 548171: 'Lounge station', 883494: 'Lounge station', 735624: 'Lounge station'}
for sid, use in USED.items():
    d = json.load(open(os.path.join(W, f'fs-{sid}', 'page.json')))
    assert d['licence'] == 'CC0 1.0', (sid, d['licence'])
    print(f"- {use}: [{d['title']}]({d['page']}) by {d['user']}, CC0")

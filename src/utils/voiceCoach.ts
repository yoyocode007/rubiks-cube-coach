export type VoiceCommand = 'next' | 'repeat' | 'back'

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
}

function pickFriendlyVoice(): SpeechSynthesisVoice | null {
  if (!isSpeechSynthesisSupported()) return null
  const voices = window.speechSynthesis.getVoices()
  if (!voices || voices.length === 0) return null
  const preferredNames = ['Samantha', 'Karen', 'Moira', 'Daniel', 'Alex', 'Google US English']
  for (const name of preferredNames) {
    const match = voices.find((v) => v.name.includes(name) && v.lang.startsWith('en'))
    if (match) return match
  }
  return voices.find((v) => v.lang.startsWith('en-US')) ?? voices.find((v) => v.lang.startsWith('en')) ?? null
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return
  try {
    window.speechSynthesis.cancel()
  } catch {
    // Ignore iOS Safari synthesis quirks
  }
}

export function speakCoachLine(text: string): void {
  if (!isSpeechSynthesisSupported() || !text.trim()) return
  try {
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    utter.lang = 'en-US'
    utter.rate = 0.94
    utter.pitch = 1.04
    utter.volume = 1.0
    const voice = pickFriendlyVoice()
    if (voice) utter.voice = voice
    window.speechSynthesis.speak(utter)
  } catch {
    // Graceful no-op if speech synthesis is blocked
  }
}

// ---------- Optional Hands-Free Voice Commands ("Next", "Repeat", "Back") ----------

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  length: number
  [index: number]: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  resultIndex: number
  results: {
    length: number
    [index: number]: SpeechRecognitionResultLike
  }
}

interface SpeechRecognitionErrorEventLike {
  error: string
}

interface SpeechRecognitionInstance {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export function isVoiceCommandsSupported(): boolean {
  return getSpeechRecognitionCtor() !== null
}

export function parseVoiceCommand(transcript: string): VoiceCommand | null {
  const clean = transcript.toLowerCase().trim()
  if (!clean) return null
  if (/\b(next|forward|continue|done|go on)\b/.test(clean)) return 'next'
  if (/\b(repeat|again|replay|say again)\b/.test(clean)) return 'repeat'
  if (/\b(back|previous|undo|go back)\b/.test(clean)) return 'back'
  return null
}

export interface VoiceCommandController {
  stop: () => void
}

export function startVoiceCommandListener(
  onCommand: (cmd: VoiceCommand) => void,
  onStatusChange: (status: 'listening' | 'stopped' | 'unavailable', reason?: string) => void,
): VoiceCommandController {
  const Ctor = getSpeechRecognitionCtor()
  if (!Ctor) {
    onStatusChange(
      'unavailable',
      'Voice commands aren\'t available in this browser — the big Next, Repeat & Back buttons always work 100% offline!',
    )
    return { stop: () => {} }
  }

  let active = true
  let lastTriggerAt = 0
  let recognition: SpeechRecognitionInstance | null = null

  const launch = () => {
    if (!active) return
    try {
      recognition = new Ctor()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = 'en-US'

      recognition.onresult = (event) => {
        const now = Date.now()
        if (now - lastTriggerAt < 900) return
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const text = event.results[i][0]?.transcript ?? ''
          const cmd = parseVoiceCommand(text)
          if (cmd) {
            lastTriggerAt = now
            onCommand(cmd)
            break
          }
        }
      }

      recognition.onerror = (err) => {
        if (err.error === 'not-allowed' || err.error === 'service-not-allowed' || err.error === 'network') {
          active = false
          onStatusChange(
            'unavailable',
            err.error === 'network'
              ? 'Voice commands need an internet connection on iPad Safari. The big hands-free buttons work 100% offline!'
              : 'Microphone permission was not granted. Use the big Next, Repeat & Back buttons anytime!',
          )
        }
      }

      recognition.onend = () => {
        if (active) {
          // Restart seamlessly on iOS Safari where continuous mode stops after silence
          window.setTimeout(() => {
            if (active) launch()
          }, 300)
        }
      }

      recognition.start()
      onStatusChange('listening')
    } catch {
      active = false
      onStatusChange(
        'unavailable',
        'Voice commands could not start here. Use the big Next, Repeat & Back buttons anytime!',
      )
    }
  }

  launch()

  return {
    stop: () => {
      active = false
      try {
        recognition?.stop()
      } catch {
        // Ignore stop errors
      }
      onStatusChange('stopped')
    },
  }
}

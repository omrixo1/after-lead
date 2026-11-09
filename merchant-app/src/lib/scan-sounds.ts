/** Beeps pour feedback scan (douchette / caméra). */

let okAudio: HTMLAudioElement | null = null
let errAudio: HTMLAudioElement | null = null

function playMp3(
  slot: 'ok' | 'err',
  src: string,
  fallback: () => void,
) {
  try {
    let audio = slot === 'ok' ? okAudio : errAudio
    if (!audio) {
      audio = new Audio(src)
      audio.preload = 'auto'
      audio.volume = 0.85
      if (slot === 'ok') okAudio = audio
      else errAudio = audio
    }
    audio.currentTime = 0
    void audio.play().catch(fallback)
  } catch {
    fallback()
  }
}

function toneBeep(kind: 'ok' | 'warn' | 'err' | 'double') {
  try {
    const ctx = new AudioContext()
    const play = (freq: number, start: number, dur: number) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.connect(g)
      g.connect(ctx.destination)
      o.frequency.value = freq
      g.gain.value = 0.09
      o.start(ctx.currentTime + start)
      o.stop(ctx.currentTime + start + dur)
    }
    if (kind === 'ok') {
      play(880, 0, 0.08)
    } else if (kind === 'warn' || kind === 'double') {
      play(520, 0, 0.07)
      play(520, 0.12, 0.07)
    } else {
      play(180, 0, 0.22)
    }
    window.setTimeout(() => void ctx.close(), 500)
  } catch {
    /* ignore */
  }
}

export function scanBeep(kind: 'ok' | 'warn' | 'err' | 'double') {
  if (kind === 'ok') {
    playMp3('ok', '/sounds/scan-ok.mp3', () => toneBeep('ok'))
    return
  }
  if (kind === 'err') {
    playMp3('err', '/sounds/scan-err.mp3', () => toneBeep('err'))
    return
  }
  toneBeep(kind)
}

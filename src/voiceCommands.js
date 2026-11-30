import { useEffect, useRef } from 'react'

function normalizedSpeech(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export function isGamerVoiceCommand(transcript) {
  const speech = normalizedSpeech(transcript)
  return /\b(?:vision x|vision|polcord|pol cord|poll cord|paul cord)\s+modo gamer\b/.test(speech)
}

export function useGamerVoiceCommand(onCommand, onNotice, enabled = true) {
  const commandRef = useRef(onCommand)
  const noticeRef = useRef(onNotice)
  commandRef.current = onCommand
  noticeRef.current = onNotice

  useEffect(() => {
    if (!enabled) return undefined
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) return undefined
    const recognition = new Recognition()
    let active = true, listening = false, blocked = false, restartTimer = 0
    recognition.lang = 'pt-BR'
    recognition.continuous = true
    recognition.interimResults = false

    const start = () => {
      if (!active || listening || blocked) return
      try { recognition.start(); listening = true } catch { /* uma sessão anterior ainda pode estar encerrando */ }
    }
    recognition.onresult = (event) => {
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        if (event.results[index].isFinal && isGamerVoiceCommand(event.results[index][0]?.transcript)) commandRef.current?.()
      }
    }
    recognition.onerror = (event) => {
      listening = false
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        blocked = true
        noticeRef.current?.('Permita o uso do microfone para ativar o comando “Vision X, Modo Gamer”.')
      }
    }
    recognition.onend = () => {
      listening = false
      if (active && !blocked) restartTimer = window.setTimeout(start, 500)
    }
    window.addEventListener('pointerdown', start)
    return () => {
      active = false
      window.clearTimeout(restartTimer)
      window.removeEventListener('pointerdown', start)
      try { recognition.abort() } catch { /* já encerrado */ }
    }
  }, [enabled])
}

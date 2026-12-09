import { LiveServerMessage, Modality } from '@google/genai';
import { IncomingMessage } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { LIVE_TRANSLATE_MODEL, liveAi } from './gemini.js';

export function attachLiveTranslateWs(wss: WebSocketServer): void {
  wss.on('connection', async (clientWs: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const targetLang = url.searchParams.get('targetLang') || 'ar';
    const voiceName = url.searchParams.get('voiceName') || '';

    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          message: 'مفتاح GEMINI_API_KEY غير مُعد في الخادم (Settings > Secrets).',
        }),
      );
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosed = false;

    try {
      const config: {
        responseModalities: Modality[];
        inputAudioTranscription: Record<string, never>;
        outputAudioTranscription: Record<string, never>;
        translationConfig: {
          targetLanguageCode: string;
          echoTargetLanguage: boolean;
        };
        speechConfig?: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: string };
          };
        };
      } = {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode: targetLang,
          echoTargetLanguage: false,
        },
      };

      // Optional preset voice; omit to mirror each speaker's voice
      if (voiceName) {
        config.speechConfig = {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        };
      }

      session = await liveAi.live.connect({
        model: LIVE_TRANSLATE_MODEL,
        config,
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (isClosed || clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                }),
              );
            }

            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                }),
              );
            }

            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({
                    type: 'audio',
                    audio: part.inlineData.data,
                  }),
                );
              }
            }
          },
          onerror: (err: unknown) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              const msg = err instanceof Error ? err.message : 'خطأ في اتصال الترجمة الفورية';
              clientWs.send(JSON.stringify({ type: 'error', message: msg }));
            }
          },
          onclose: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      });

      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'ready', model: LIVE_TRANSLATE_MODEL }));
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'تعذر بدء جلسة الترجمة الفورية عبر Gemini Live.';
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'error', message: msg }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session || isClosed) return;
      try {
        const payload = JSON.parse(raw.toString()) as { audio?: string };
        if (payload.audio) {
          session.sendRealtimeInput({
            audio: { data: payload.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {
        // ignore malformed packets
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        session?.close();
      } catch {
        // ignore
      }
    });
  });
}

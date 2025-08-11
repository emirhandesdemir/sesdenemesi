'use server';

/**
 * @fileOverview A voice transformation AI agent that converts a user's voice into a natural-sounding female voice.
 *
 * - voiceToFemale - A function that handles the voice transformation process.
 * - VoiceToFemaleInput - The input type for the voiceToFemale function.
 * - VoiceToFemaleOutput - The return type for the voiceToFemale function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';
import wav from 'wav';

const VoiceToFemaleInputSchema = z.object({
  audioDataUri: z
    .string()
    .describe(
      "The audio data URI of the user's voice recording, must include a MIME type and use Base64 encoding. Expected format: 'data:<mimetype>;base64,<encoded_data>'" // Corrected description
    ),
});
export type VoiceToFemaleInput = z.infer<typeof VoiceToFemaleInputSchema>;

const VoiceToFemaleOutputSchema = z.object({
  transformedAudio: z
    .string()
    .describe('The transformed audio data URI in WAV format.'),
});
export type VoiceToFemaleOutput = z.infer<typeof VoiceToFemaleOutputSchema>;

export async function voiceToFemale(input: VoiceToFemaleInput): Promise<VoiceToFemaleOutput> {
  return voiceToFemaleFlow(input);
}

async function toWav(
  pcmData: Buffer,
  channels = 1,
  rate = 24000,
  sampleWidth = 2
): Promise<string> {
  return new Promise((resolve, reject) => {
    const writer = new wav.Writer({
      channels,
      sampleRate: rate,
      bitDepth: sampleWidth * 8,
    });

    let bufs = [] as any[];
    writer.on('error', reject);
    writer.on('data', function (d) {
      bufs.push(d);
    });
    writer.on('end', function () {
      resolve(Buffer.concat(bufs).toString('base64'));
    });

    writer.write(pcmData);
    writer.end();
  });
}

const voiceToFemaleFlow = ai.defineFlow(
  {
    name: 'voiceToFemaleFlow',
    inputSchema: VoiceToFemaleInputSchema,
    outputSchema: VoiceToFemaleOutputSchema,
  },
  async input => {
    // Step 1: Transcribe the audio to text
    const {text: transcribedText} = await ai.generate({
      model: 'googleai/gemini-2.0-flash', // A model that supports audio input for transcription
      prompt: [
        {text: 'Bu ses kaydını yazıya dök.'},
        {media: {url: input.audioDataUri}}
      ]
    });

    console.log('Transcribed Text:', transcribedText);

    if (!transcribedText || transcribedText.trim() === '') {
      throw new Error('Ses yazıya dökülemedi veya kayıt boş.');
    }

    // Step 2: Convert the transcribed text to female voice
    const {media} = await ai.generate({
      model: 'googleai/gemini-2.5-flash-preview-tts',
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {voiceName: 'Algenib'}, // This is a female voice preset
          },
        },
      },
      prompt: `Lütfen bu metni genç, enerjik ve doğal bir kadın sesiyle, akıcı bir tonlama kullanarak Türkçe olarak seslendir: "${transcribedText}"`
    });

    if (!media?.url) {
      console.error('TTS model returned no media for text:', transcribedText);
      throw new Error('Yapay zeka ses üretemedi. Lütfen daha net bir kayıt yapmayı deneyin.');
    }

    const audioBuffer = Buffer.from(
      media.url.substring(media.url.indexOf(',') + 1),
      'base64'
    );
    const transformedAudio = 'data:audio/wav;base64,' + (await toWav(audioBuffer));

    return {transformedAudio};
  }
);

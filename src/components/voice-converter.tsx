'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { Mic, StopCircle, Play, Pause, Download, Trash2, Loader2, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { voiceToFemale } from '@/ai/flows/voice-to-female';
import { Separator } from './ui/separator';

export default function VoiceConverter() {
    const { toast } = useToast();

    const [isRecording, setIsRecording] = useState(false);
    const [isConverting, setIsConverting] = useState(false);
    const [originalAudio, setOriginalAudio] = useState<{ url: string; blob: Blob } | null>(null);
    const [transformedAudioUrl, setTransformedAudioUrl] = useState<string | null>(null);

    const [isOriginalPlaying, setOriginalPlaying] = useState(false);
    const [isTransformedPlaying, setTransformedPlaying] = useState(false);

    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const originalAudioRef = useRef<HTMLAudioElement | null>(null);
    const transformedAudioRef = useRef<HTMLAudioElement | null>(null);
    
    useEffect(() => {
        // Cleanup URL objects when component unmounts
        return () => {
            if (originalAudio) {
                URL.revokeObjectURL(originalAudio.url);
            }
            if (transformedAudioUrl) {
                URL.revokeObjectURL(transformedAudioUrl);
            }
        };
    }, [originalAudio, transformedAudioUrl]);
    
    useEffect(() => {
        const oAudio = originalAudioRef.current;
        const tAudio = transformedAudioRef.current;
    
        const handleOriginalEnd = () => setOriginalPlaying(false);
        const handleTransformedEnd = () => setTransformedPlaying(false);
    
        if (oAudio) {
            oAudio.addEventListener('ended', handleOriginalEnd);
        }
        if (tAudio) {
            tAudio.addEventListener('ended', handleTransformedEnd);
        }
    
        return () => {
             if (oAudio) {
                oAudio.removeEventListener('ended', handleOriginalEnd);
             }
             if (tAudio) {
                tAudio.removeEventListener('ended', handleTransformedEnd);
             }
        }
    }, [originalAudio, transformedAudioUrl]);


    const handleReset = useCallback(() => {
        setIsRecording(false);
        setIsConverting(false);
        if (originalAudio) {
            URL.revokeObjectURL(originalAudio.url);
        }
        setOriginalAudio(null);
        if (transformedAudioUrl) {
            URL.revokeObjectURL(transformedAudioUrl);
        }
        setTransformedAudioUrl(null);
        setOriginalPlaying(false);
        setTransformedPlaying(false);
        
        originalAudioRef.current?.pause();
        transformedAudioRef.current?.pause();

        audioChunksRef.current = [];
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
        }
    }, [originalAudio, transformedAudioUrl]);

    const startRecording = useCallback(async () => {
        handleReset();
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                mediaRecorderRef.current = new MediaRecorder(stream, { mimeType: 'audio/webm' });
                mediaRecorderRef.current.ondataavailable = (event) => {
                    audioChunksRef.current.push(event.data);
                };
                mediaRecorderRef.current.onstop = async () => {
                    const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
                    const audioUrl = URL.createObjectURL(audioBlob);
                    setOriginalAudio({ url: audioUrl, blob: audioBlob });
                    audioChunksRef.current = [];
                    stream.getTracks().forEach(track => track.stop());

                    // Start conversion immediately
                    setIsConverting(true);
                    setTransformedAudioUrl(null);
                    const reader = new FileReader();
                    reader.readAsDataURL(audioBlob);
                    reader.onloadend = async () => {
                        const base64Audio = reader.result as string;
                        try {
                            const result = await voiceToFemale({ audioDataUri: base64Audio });
                            if (result.transformedAudio) {
                                // Convert base64 back to a blob to create an object URL
                                const fetchRes = await fetch(result.transformedAudio);
                                const blob = await fetchRes.blob();
                                const url = URL.createObjectURL(blob);
                                setTransformedAudioUrl(url);
                            } else {
                                throw new Error('Dönüştürme başarısız oldu.');
                            }
                        } catch (error) {
                            console.error('Voice conversion error:', error);
                            let errorMessage = 'Bilinmeyen bir hata oluştu.';
                             if (error instanceof Error) {
                                if (error.message.includes('429')) {
                                    errorMessage = 'Ücretsiz deneme limitinizi doldurdunuz. Devam etmek için lütfen Google AI planınızı yükseltin.';
                                } else {
                                    errorMessage = error.message;
                                }
                            }
                            toast({
                                variant: 'destructive',
                                title: 'Hata',
                                description: errorMessage,
                            });
                            setTransformedAudioUrl(null);
                        } finally {
                            setIsConverting(false);
                        }
                    };
                };
                mediaRecorderRef.current.start();
                setIsRecording(true);
            } catch (err) {
                console.error('Error accessing microphone:', err);
                toast({
                    variant: 'destructive',
                    title: 'Mikrofon Hatası',
                    description: 'Mikrofona erişim izni reddedildi veya mikrofon bulunamadı.',
                });
            }
        }
    }, [handleReset, toast]);

    const stopRecording = useCallback(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
            mediaRecorderRef.current.stop();
            setIsRecording(false);
        }
    }, []);

    const togglePlay = (
        type: 'original' | 'transformed',
    ) => {
        const audioRef = type === 'original' ? originalAudioRef : transformedAudioRef;
        const isPlaying = type === 'original' ? isOriginalPlaying : isTransformedPlaying;
        const setIsPlaying = type === 'original' ? setOriginalPlaying : setTransformedPlaying;

        if (audioRef.current) {
            if (isPlaying) {
                audioRef.current.pause();
                setIsPlaying(false);
            } else {
                if (type === 'original') {
                    transformedAudioRef.current?.pause();
                    setTransformedPlaying(false);
                }
                else {
                    originalAudioRef.current?.pause();
                    setOriginalPlaying(false);
                }
                
                audioRef.current.play().catch(e => console.error("Play error:", e));
                setIsPlaying(true);
            }
        }
    };
    
    const handleDownload = useCallback(() => {
        if (transformedAudioUrl) {
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = transformedAudioUrl;
            a.download = 'donusturulmus_ses.wav';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        }
    }, [transformedAudioUrl]);

    const RecordButton = () => (
        <div className="relative flex justify-center items-center">
            {isRecording && (
                <>
                    <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-primary/75 opacity-75"></span>
                    <span className="animate-pulse-ring delay-500 absolute inline-flex h-full w-full rounded-full bg-primary/75 opacity-75"></span>
                </>
            )}
            <Button
                onClick={isRecording ? stopRecording : startRecording}
                size="icon"
                className="relative h-20 w-20 rounded-full shadow-lg"
                aria-label={isRecording ? 'Kaydı Durdur' : 'Kayıt Başlat'}
            >
                {isRecording ? (
                    <StopCircle className="h-10 w-10" />
                ) : (
                    <Mic className="h-10 w-10" />
                )}
            </Button>
        </div>
    );

    const AudioPlayer = ({ title, url, audioRef, isPlaying, onTogglePlay, onDownload, isConvertingPlayer }: {
        title: string,
        url: string | null,
        audioRef: React.RefObject<HTMLAudioElement>,
        isPlaying: boolean,
        onTogglePlay: () => void,
        onDownload?: () => void,
        isConvertingPlayer?: boolean
    }) => {
        if (!url && !isConvertingPlayer) return null;

        return (
            <div className="w-full space-y-2 rounded-lg border bg-secondary/50 p-4">
                <h3 className="font-semibold text-foreground">{title}</h3>
                {isConvertingPlayer ? (
                    <div className="flex items-center justify-center h-10">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        <span className="ml-3 text-muted-foreground">Sesiniz dönüştürülüyor...</span>
                    </div>
                ) : (
                    url && <>
                        <audio ref={audioRef} src={url} preload="auto" className="hidden" />
                        <div className="flex items-center justify-between">
                            <Button onClick={onTogglePlay} variant="ghost" size="icon">
                                {isPlaying ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
                            </Button>
                            {onDownload && (
                                <Button onClick={onDownload} variant="outline" size="icon">
                                    <Download className="h-5 w-5" />
                                </Button>
                            )}
                        </div>
                    </>
                )}
            </div>
        );
    };

    return (
        <Card className="w-full max-w-md shadow-2xl shadow-primary/10">
            <CardHeader className="text-center">
                <div className="flex justify-center mb-4">
                  <Wand2 className="h-10 w-10 text-primary" />
                </div>
                <CardTitle className="text-3xl font-bold">Sesten Kadına</CardTitle>
                <CardDescription>Sesinizi kaydedin, yapay zeka ile sihirli bir dokunuşla kadın sesine dönüştürelim.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="flex justify-center py-8">
                    <RecordButton />
                </div>
                
                {(originalAudio || isConverting) && (
                    <div className="space-y-4">
                        <Separator />
                        {originalAudio && <AudioPlayer 
                            title="Orijinal Kayıt"
                            url={originalAudio.url}
                            audioRef={originalAudioRef}
                            isPlaying={isOriginalPlaying}
                            onTogglePlay={() => togglePlay('original')}
                        />}
                         <AudioPlayer 
                            title="Dönüştürülmüş Ses"
                            url={transformedAudioUrl}
                            audioRef={transformedAudioRef}
                            isPlaying={isTransformedPlaying}
                            onTogglePlay={() => togglePlay('transformed')}
                            onDownload={handleDownload}
                            isConvertingPlayer={isConverting}
                        />
                    </div>
                )}
            </CardContent>
            {(originalAudio) && (
                 <CardFooter>
                    <Button onClick={handleReset} variant="outline" className="w-full">
                        <Trash2 className="mr-2 h-4 w-4" />
                        Yeni Kayıt
                    </Button>
                 </CardFooter>
            )}
        </Card>
    );
}

'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { Mic, StopCircle, Play, Pause, Download, Trash2, Loader2, Wand2, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { voiceToFemale } from '@/ai/flows/voice-to-female';
import { Separator } from './ui/separator';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';

const DAILY_LIMIT = 15;
const USAGE_STORAGE_KEY = 'voiceConverterUsage';

interface UsageData {
    date: string; // YYYY-MM-DD
    count: number;
}


export default function VoiceConverter() {
    const { toast } = useToast();

    const [isRecording, setIsRecording] = useState(false);
    const [isConverting, setIsConverting] = useState(false);
    const [originalAudio, setOriginalAudio] = useState<{ url: string; blob: Blob } | null>(null);
    const [transformedAudioUrl, setTransformedAudioUrl] = useState<string | null>(null);

    const [isOriginalPlaying, setOriginalPlaying] = useState(false);
    const [isTransformedPlaying, setTransformedPlaying] = useState(false);
    const [remainingLimit, setRemainingLimit] = useState(DAILY_LIMIT);

    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const originalAudioRef = useRef<HTMLAudioElement | null>(null);
    const transformedAudioRef = useRef<HTMLAudioElement | null>(null);

     // ---- QUOTA MANAGEMENT ----
    const getUsageData = (): UsageData => {
        try {
            const storedData = localStorage.getItem(USAGE_STORAGE_KEY);
            if (!storedData) return { date: new Date().toISOString().split('T')[0], count: 0 };
            const data: UsageData = JSON.parse(storedData);
            const today = new Date().toISOString().split('T')[0];
            if (data.date !== today) {
                // It's a new day, reset the count
                return { date: today, count: 0 };
            }
            return data;
        } catch (error) {
            console.error("Could not parse usage data:", error);
            return { date: new Date().toISOString().split('T')[0], count: 0 };
        }
    };

    const incrementUsage = () => {
        const usageData = getUsageData();
        usageData.count += 1;
        localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify(usageData));
        setRemainingLimit(DAILY_LIMIT - usageData.count);
    };

    useEffect(() => {
        const usageData = getUsageData();
        setRemainingLimit(DAILY_LIMIT - usageData.count);
    }, []);
    // ---- END QUOTA MANAGEMENT ----


    const cleanupAudio = useCallback((type: 'original' | 'transformed') => {
        if (type === 'original' && originalAudioRef.current) {
            originalAudioRef.current.removeEventListener('play', () => setOriginalPlaying(true));
            originalAudioRef.current.removeEventListener('pause', () => setOriginalPlaying(false));
            originalAudioRef.current.removeEventListener('ended', () => setOriginalPlaying(false));
            originalAudioRef.current.pause();
            URL.revokeObjectURL(originalAudioRef.current.src);
            originalAudioRef.current = null;
        } else if (type === 'transformed' && transformedAudioRef.current) {
            transformedAudioRef.current.removeEventListener('play', () => setTransformedPlaying(true));
            transformedAudioRef.current.removeEventListener('pause', () => setTransformedPlaying(false));
            transformedAudioRef.current.removeEventListener('ended', () => setTransformedPlaying(false));
            transformedAudioRef.current.pause();
            URL.revokeObjectURL(transformedAudioRef.current.src);
            transformedAudioRef.current = null;
        }
    }, []);

    const handleReset = useCallback(() => {
        setIsRecording(false);
        setIsConverting(false);

        cleanupAudio('original');
        cleanupAudio('transformed');
        
        setOriginalAudio(null);
        setTransformedAudioUrl(null);

        setOriginalPlaying(false);
        setTransformedPlaying(false);
        
        audioChunksRef.current = [];
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
        }
    }, [cleanupAudio]);

    const startRecording = useCallback(async () => {
        if (getUsageData().count >= DAILY_LIMIT) {
             toast({
                variant: 'destructive',
                title: 'Limit Doldu',
                description: "Test limitiniz doldu. Devam etmek için lütfen ödeme yapın.",
            });
            return;
        }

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
                                setTransformedAudioUrl(result.transformedAudio);
                                incrementUsage();
                            } else {
                                throw new Error('Dönüştürme başarısız oldu.');
                            }
                        } catch (error) {
                            console.error('Voice conversion error:', error);
                            let errorMessage = 'Bilinmeyen bir hata oluştu.';
                             if (error instanceof Error) {
                                if (error.message.includes('429')) {
                                    errorMessage = 'Test limitiniz doldu. Devam etmek için lütfen ödeme yapın.';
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

    const togglePlay = (type: 'original' | 'transformed') => {
        const audioRef = type === 'original' ? originalAudioRef : transformedAudioRef;
        const url = type === 'original' ? originalAudio?.url : transformedAudioUrl;
        const isPlaying = type === 'original' ? isOriginalPlaying : isTransformedPlaying;
        const setIsPlaying = type === 'original' ? setOriginalPlaying : setTransformedPlaying;
        
        if (!url) return;

        if (isPlaying) {
            audioRef.current?.pause();
            setIsPlaying(false);
        } else {
            // Stop the other audio if it's playing
            if(type === 'original') {
                transformedAudioRef.current?.pause();
                setTransformedPlaying(false);
            } else {
                originalAudioRef.current?.pause();
                setOriginalPlaying(false);
            }

            if (!audioRef.current || audioRef.current.src !== url) {
                cleanupAudio(type);
                audioRef.current = new Audio(url);
                audioRef.current.addEventListener('play', () => setIsPlaying(true));
                audioRef.current.addEventListener('pause', () => setIsPlaying(false));
                audioRef.current.addEventListener('ended', () => setIsPlaying(false));
            }
            audioRef.current.play().catch(e => console.error("Error playing audio:", e));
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
    
    useEffect(() => {
        return () => {
            cleanupAudio('original');
            cleanupAudio('transformed');
        }
    }, [cleanupAudio]);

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

    const AudioPlayer = ({ title, url, isPlaying, onTogglePlay, onDownload, isConvertingPlayer }: {
        title: string,
        url: string | null,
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
        <div className="flex flex-col items-center space-y-4">
        <Card className="w-full max-w-md shadow-2xl shadow-primary/10">
            <CardHeader className="text-center">
                <div className="flex justify-center mb-4">
                  <Wand2 className="h-10 w-10 text-primary" />
                </div>
                <CardTitle className="text-3xl font-bold">Sesten Kadına</CardTitle>
                <CardDescription>Sesinizi kaydedin, yapay zeka ile sihirli bir dokunuşla kadın sesine dönüştürelim.</CardDescription>
                
                 <TooltipProvider>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <div className="!mt-4 text-sm font-medium text-primary flex items-center justify-center cursor-pointer">
                                Günlük Kalan Hak: {remainingLimit} / {DAILY_LIMIT}
                                <Info className="h-4 w-4 ml-2" />
                            </div>
                        </TooltipTrigger>
                        <TooltipContent>
                            <p>Ücretsiz deneme sürümü günlük 15 dönüşüm ile sınırlıdır.</p>
                        </TooltipContent>
                    </Tooltip>
                </TooltipProvider>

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
                            isPlaying={isOriginalPlaying}
                            onTogglePlay={() => togglePlay('original')}
                        />}
                         <AudioPlayer 
                            title="Dönüştürülmüş Ses"
                            url={transformedAudioUrl}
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
        <p className="text-center text-sm text-muted-foreground mt-4">
            Kodlayan ve Editleyen Baran
        </p>
        </div>
    );
}

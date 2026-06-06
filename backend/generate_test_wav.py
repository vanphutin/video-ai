import wave
import struct
import math

def generate_sine_wave(file_path, duration=3.0, sample_rate=44100, frequency=440.0):
    # Calculate number of samples
    num_samples = int(duration * sample_rate)
    
    # Open WAV file
    with wave.open(file_path, 'wb') as wav_file:
        # Set parameters: 1 channel (mono), 2 bytes per sample (16-bit), sample rate
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        
        # Generate samples
        for i in range(num_samples):
            # Calculate sample value
            t = float(i) / sample_rate
            value = int(32767.0 * math.sin(2.0 * math.pi * frequency * t))
            # Pack as 16-bit signed integer
            data = struct.pack('<h', value)
            wav_file.writeframesraw(data)

if __name__ == '__main__':
    generate_sine_wave('test_audio.wav', duration=3.0)
    print("Generated 3-second sine wave 'test_audio.wav' successfully!")

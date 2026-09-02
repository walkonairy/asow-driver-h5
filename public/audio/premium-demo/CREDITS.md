# High-quality engine loop sources

These recordings came from the Sonniss 2020 game-audio collection and were created by Soundholder or Pole Position Production. Keep the original collection terms with any private copy of these files.

- Collection mirror: https://ftpmirror.your.org/pub/misc/sonniss2020/individual/
- Creator folders: Soundholder and Pole Position Production
- Runtime processing: Web Audio playback-rate control, per-layer gain matching, equal-power RPM crossfades, low-RPM low-pass filtering, and shared car-audio EQ.
- Extracted idle loops use a 120 ms circular crossfade and were normalized to -30 dBFS RMS with at least 18 dB peak headroom.
- Newly extracted continuous RPM loops are loudness-matched around -24 dBFS RMS with a -6 dBFS peak ceiling. Derived layers always come from the same vehicle recording and are named `derived`; they are not represented as independent RPM recordings.
- Throttle one-shots were high-passed at 35 Hz, low-passed at 5 kHz, normalized to -6 dBFS peak, and given short edge fades before the runtime envelope.

## Lexus LFA 4.8 V10

- Source folder: `Soundholder - Lexus LFA 4.8 V10`
- `lfa-v10-2000.wav` from `Lexus LFA 06 - ONB - Designed - 2k RPM loop mono.wav`
- `lfa-v10-8000.wav` from `Lexus LFA 12 - INT - Designed - 8k RPM loop stereo XY.wav`
- `lfa-v10-idle.wav` is the stable 63.888125–69.221625 second idle section from Pole Position's `Audi, R8, t3, Onbrd, Start, Fast, Drive, Stop, Reverse, Stop, Drive, Engine, Right, DPA4061.wav`. It is a compatible V10 low-RPM layer, not an LFA recording.
- `lfa-v10-throttle.wav` is the 71.58–72.30 second V10 throttle-on section from the same Audi R8 recording.
- Runtime playback skips the first 150 ms of the LFA throttle one-shot so its effective mechanical attack matches the immediate Cayenne response. The compatible V10 idle layer is calibrated at an 800 RPM audio anchor to avoid excessive low-speed pitch-up.
- The 8,000 RPM loop received a 20 ms circular equal-power seam repair.

## Audi R8 2017 5.2 V10

- Source folder: `Pole Position - Audi R8 2017`
- `r8-v10-idle.wav` is the stable 63.888125–69.221625 second real R8 idle section from `Audi, R8, t3, Onbrd, Start, Fast, Drive, Stop, Reverse, Stop, Drive, Engine, Right, DPA4061.wav`, calibrated at 800 RPM.
- `r8-v10-throttle.wav` is the 71.58–72.30 second real R8 throttle-on section from the same recording. Runtime skips the first 150 ms of weak lead-in so the audible response starts with the mechanical attack.
- `r8-v10-3300.wav` is the stable 49.50–53.00 second onboard section from the same recording, calibrated around 3,300 RPM and repaired with a 120 ms circular equal-power seam.
- `r8-v10-6000-derived.wav` is the same R8 mechanical section pitch-scaled by 1.818 for high-RPM coverage and repaired with an 80 ms circular seam. It is a same-car derivative, not an independent 6,000 RPM recording.
- The exterior R8 recordings were not mixed into runtime playback because their distance, road ambience, and Doppler movement conflict with the project's immediate in-car mechanical response target.

## Subaru Impreza GD WRX

- Source folders: `Soundholder - Subaru Legacy 2.5 GT` and `Soundholder - Subaru Impreza GD WRX`
- `wrx-boxer-idle.wav` is the stable 7.0–14.5 second idle section from `Subaru Legacy 2.5 GT - 02 - ONB - Designed - start idle gas pressing off.wav`.
- `wrx-boxer-throttle.wav` is the 17.58–18.32 second stationary throttle-on section from that recording.
- `wrx-boxer-2000.wav` from `Subaru Legacy 2.5 GT - 08 - ONB - Designed - 2k RPM loop.wav`.
- `wrx-5000.wav` from `Subaru Impreza GD WRX 11 - ONB - Exhaust - 5k rpm loop mono.wav`
- `wrx-6000.wav` from `Subaru Impreza GD WRX 12 - INT - 6k rpm loop stereo.wav`
- The continuous WRX layers use a 55 Hz high-pass, a 2.5 dB cut at 340 Hz, and a 1.2 dB lift at 1.6 kHz; the throttle one-shot bypasses this background-only EQ. The 2,000 RPM layer is reduced by another 2 dB so the 1,200-2,200 RPM range stays controlled on the vehicle speakers.
- Runtime playback skips the first 220 ms of the WRX throttle one-shot and uses the same 1,250-1,450 RPM idle crossfade window as the Cayenne, while retaining the WRX-specific level and EQ tuning.
- The 5,000 and 6,000 RPM deployment copies received 40 ms and 30 ms circular equal-power seam repairs respectively.

## Porsche Cayenne I 4.8 V8

- Source folder: `Soundholder - Engine Game Loops` and `Soundholder - Porsche Cayenne I 4.8 V8`
- `cayenne-v8-idle.wav` is the stable 8.0–13.0 second idle section from Pole Position's `Mercedes_C63_t1_Onbrd_Start_Slow_Drive_Stop_Reverse_Stop_Drive_Stop_Off_Engine_B.wav`. It is a compatible naturally aspirated cross-plane V8 low-RPM layer, not a Cayenne recording.
- `cayenne-v8-throttle.wav` is the 18.56–19.32 second V8 throttle-on section from the same Mercedes recording.
- `cayenne-v8-2000.wav` from `Porsche Cayenne I 4.8 V8 engine 2k rpm loop mono.wav`
- `cayenne-v8-5000.wav` from `Porsche Cayenne I 4.8 V8 engine 5k rpm loop mono.wav`
- Both deployment copies received a 40 ms circular equal-power seam repair.

## Chevrolet Camaro ZL1 2014

- Source folder: `Pole Position - Camaro ZL1 2014`
- `camaro-zl1-idle.wav` is the 69.00–76.50 second exhaust idle section from `Camaro_ZL1_t11_Onbrd_On_Idle_Blips_Off_Exhaust_Mix.wav`, calibrated at 800 RPM.
- `camaro-zl1-1950.wav`, `camaro-zl1-3720.wav`, and `camaro-zl1-4990.wav` are the 98.00–106.50, 129.00–139.50, and 161.00–169.00 second stable-neutral sections from `Camaro_ZL1_t7_Onbrd_Start_Idle_Blips_Steady_in_Neutral_Off_Engine_Intake_DPA4062.wav`.
- `camaro-zl1-throttle.wav` is the 77.88–78.68 second real throttle-on event from the exhaust recording. Runtime skips its 30 ms safety lead for an immediate mechanical attack.
- All four continuous layers use a 120 ms circular equal-power seam repair.

## Dodge Viper GTS 2014

- Source folder: `Pole Position - Dodge Viper GTS 2014`
- `viper-gts-idle.wav` is the 3.00–10.50 second real idle section from `Dodge_Viper_GTS_t1_Onbrd_Start_Slow_Drive_Stop_Reverse_Stop_Drive_Stop_Off_Engine_Right_DPA4061.wav`, calibrated at 800 RPM.
- `viper-gts-2180.wav` is the 132.00–140.00 second low/mid-RPM section from the same recording.
- `viper-gts-4000.wav` is the 29.25–30.75 second high-RPM intake section from `Dodge_Viper_GTS_t8_Onbrd_Medium_Drive_Various_Engine_Intake_DPA4062.wav`.
- `viper-gts-throttle.wav` is the 73.54–74.32 second real throttle-on event from the first recording. Runtime skips its 30 ms safety lead.
- The continuous layers use a 120 ms circular equal-power seam repair. The 4,000 RPM source is shorter than the Camaro layers and should remain a priority for vehicle listening tests.

## Mazda RX-8 RENESIS

- Source folder: `Soundholder - Mazda RX-8 231HP RENESIS`
- `rx8-rotary-4275.wav` and `rx8-rotary-5020.wav` use the complete `4k RPM loop stereo` and `5k RPM loop` recordings. Spectral calibration placed their audio anchors at approximately 4,275 and 5,020 RPM; they received 80 ms and 40 ms circular seam repairs.
- `rx8-rotary-idle-derived.wav` is a low-RPM derivative of seconds 3.00–4.20 from the 4,275 RPM recording, pitch-scaled by 0.21 and calibrated at 900 RPM. It is not a separately recorded idle.
- `rx8-rotary-throttle-derived.wav` is a short, pitch-lowered mechanical texture from the same 4,275 RPM loop. The available exterior pass-by was deliberately not used because its Doppler/road character produced the non-mechanical “whoosh” this project is avoiding.

## Porsche Macan S 3.0 V6

- Source folder: `Soundholder - Porsche Macan S 3.0 V6`
- `macan-v6-2100.wav` uses the complete `Porsche Macan S 11 - Designed - 2k RPM loop mono.wav`, spectrally calibrated around 2,100 RPM with a 40 ms circular seam repair.
- `macan-v6-idle-derived.wav` is seconds 2.00–3.60 of that loop pitch-scaled by 0.331 and calibrated at 700 RPM; `macan-v6-4500-derived.wav` is the same real loop pitch-scaled by 2.13 for high-RPM coverage. Neither is an independent RPM recording.
- `macan-v6-throttle-derived.wav` is a low/mid-RPM mechanical texture from the same loop. The exterior pass-by was excluded from runtime playback to keep Doppler and road ambience out of the immediate pedal response.

## Audi A4 Allroad 2.0 TFSI

- Source folder: `Soundholder - Engine Game Loops`
- `a4-20t-4830.wav` uses the complete `Audi A4 Allroad 2.0 TFSI Engine 4k rpm loop mono.wav`. Its measured firing order is closer to a 4,830 RPM audio anchor, and the deployment copy has a 40 ms circular seam repair.
- `a4-20t-idle-derived.wav` is seconds 1.00–1.80 pitch-scaled by 0.1655 and calibrated at 800 RPM. `a4-20t-2200-derived.wav` is seconds 0.45–2.85 pitch-scaled by 0.455 and calibrated at 2,200 RPM.
- `a4-20t-throttle-derived.wav` is a short pitch-lowered mechanical texture from the same source. These three files are derivatives, not separate idle, throttle, or 2,200 RPM recordings.

## Candidates intentionally not shipped

- `lg57mustangtv8.awc` contains anonymous PCM streams but no accompanying REL metadata or trustworthy RPM/load mapping, so it cannot yet be integrated and labeled reliably.
- The downloaded engine-sim WAV files are impulse responses for a real-time physical synthesizer, not vehicle RPM loops. They remain outside the recorded-engine profile library.

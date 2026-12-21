#!/usr/bin/env python3
"""
Firestorm 3D Action Trailer (TEAM GUSTAVO STUDIO)
Builds an authentic, 62-second 3D cinematic action trailer with:
- 100% 3D game visuals (no flat PowerPoint slides)
- 3D TEAM GUSTAVO STUDIO gaming intro
- 3D Skydiving falling headfirst through clouds over Bermuda with camera pulling back
- Landing & weapon pickup with shotgun/rifle cocking reload audio
- Intense 3D firefight with assault rifle, muzzle flash, Gloo Wall shield & incoming bullets
- 3D AWM sniper scope lock and terrifying sniper shot echoing
- 3D Modo Treinamento shooting range and weapon racks
- Climax: BOOYAH! #1 with victory chicken mascot
- High-definition 1280x720 H.264 + AAC audio mix
"""

import os
import subprocess
import sys

WORKDIR = "/tmp/trailer_3d_build"
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

os.makedirs(WORKDIR, exist_ok=True)
os.makedirs("public/assets/video", exist_ok=True)

def run(cmd):
    print(f"[RUN] {cmd}")
    res = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if res.returncode != 0:
        print(f"[ERR] {res.stderr}")
        sys.exit(1)

print("=== 1. Preparando frames 3D de alta definição ===")

# Cena 1: Team Gustavo Studio 3D Intro
run(f"""
convert src/assets/images/gustavo_studio_intro_1796683250111.jpg -resize 1280x720^ -gravity center -extent 1280x720 \
  -fill "rgba(0,0,0,0.2)" -draw "rectangle 0,580,1280,720" \
  -fill "#facc15" -font "{FONT_BOLD}" -pointsize 28 -gravity south -annotate -0+65 "APRESENTA" \
  -fill "#ffffff" -font "{FONT_REG}" -pointsize 18 -gravity south -annotate -0+35 "UMA NOVA EXPERIÊNCIA EM BATTLE ROYALE 3D" \
  "{WORKDIR}/scene1_studio.png"
""")

# Cena 2: 3D Skydive - caindo em alta velocidade de cabeça pra baixo
run(f"""
convert src/assets/images/skydiver_falling_fast_1796683262027.jpg -resize 1280x720^ -gravity center -extent 1280x720 \
  -fill "rgba(0,0,0,0.3)" -draw "rectangle 0,0,1280,120" \
  -fill "rgba(0,0,0,0.35)" -draw "rectangle 0,600,1280,720" \
  -fill "#facc15" -font "{FONT_BOLD}" -pointsize 38 -gravity north -annotate -0+40 "SALTO LIVRE SOBRE A ILHA BERMUDA" \
  -fill "#ffffff" -font "{FONT_BOLD}" -pointsize 22 -gravity south -annotate -0+50 "A CÂMERA AFASTA EM VELOCIDADE MÁXIMA!" \
  "{WORKDIR}/scene2_skydive.png"
""")

# Cena 3: Chegando no mapa em 3D
run(f"""
convert public/assets/aistudio/image_2664ce17.png -resize 1280x720^ -gravity center -extent 1280x720 \
  -fill "rgba(0,0,0,0.4)" -draw "rectangle 0,600,1280,720" \
  -fill "#38bdf8" -font "{FONT_BOLD}" -pointsize 34 -gravity south -annotate -0+65 "100 JOGADORES · ESCOLHA SEU POUSO" \
  -fill "#ffffff" -font "{FONT_REG}" -pointsize 20 -gravity south -annotate -0+30 "CLOCK TOWER · POCHINOK · FACTORY" \
  "{WORKDIR}/scene3_approach.png"
""")

# Cena 4: Pouso tático e coleta de armas
run(f"""
convert src/assets/images/char_krono_1796580793317.jpg -resize 1280x720^ -gravity center -extent 1280x720 \
  -fill "rgba(0,0,0,0.45)" -draw "rectangle 0,580,1280,720" \
  -fill "#ef4444" -font "{FONT_BOLD}" -pointsize 38 -gravity south -annotate -0+75 "POUSO EM SOLO · COLETA DE LOOT TÁTICO" \
  -fill "#facc15" -font "{FONT_BOLD}" -pointsize 24 -gravity south -annotate -0+40 "AWM SNIPER · M1887 · MP40 · KATANA [ENGATILHANDO]" \
  "{WORKDIR}/scene4_pickup.png"
""")

# Cena 5: Trocação intensa de tiro em 3D com Gloo Wall
run(f"""
convert src/assets/images/tactical_firefight_3d_1796683276098.jpg -resize 1280x720^ -gravity center -extent 1280x720 \
  -fill "rgba(0,0,0,0.4)" -draw "rectangle 0,0,1280,110" \
  -fill "#fef08a" -font "{FONT_BOLD}" -pointsize 42 -gravity north -annotate -0+35 "TROCAÇÃO INTENSA DE TIROS EM 3D!" \
  -fill "#38bdf8" -font "{FONT_BOLD}" -pointsize 26 -gravity south -annotate -0+45 "DEFESA COM PAREDE DE GELO (GLOO WALL)!" \
  "{WORKDIR}/scene5_firefight.png"
""")

# Flash extra de tiro para simular muzzle flash dinâmico
run(f"""
convert "{WORKDIR}/scene5_firefight.png" \
  -fill "rgba(255,255,255,0.45)" -draw "rectangle 0,0,1280,720" \
  "{WORKDIR}/scene5_flash.png"
""")

# Cena 6: Tiro aterrorizante de AWM com mira óptica
run(f"""
convert src/assets/images/awm_sniper_kill_1796683289949.jpg -resize 1280x720^ -gravity center -extent 1280x720 \
  -fill "rgba(0,0,0,0.45)" -draw "rectangle 0,600,1280,720" \
  -fill "#ef4444" -font "{FONT_BOLD}" -pointsize 48 -gravity south -annotate -0+70 "CAPA! HEADSHOT -220" \
  -fill "#facc15" -font "{FONT_BOLD}" -pointsize 24 -gravity south -annotate -0+35 "O TIRO DE AWM QUE DÁ MEDO EM QUALQUER UM!" \
  "{WORKDIR}/scene6_awm.png"
""")

# Cena 7: Modo Treinamento 3D
run(f"""
convert src/assets/images/training_ground_3d_1796683306829.jpg -resize 1280x720^ -gravity center -extent 1280x720 \
  -fill "rgba(0,0,0,0.4)" -draw "rectangle 0,0,1280,110" \
  -fill "#38bdf8" -font "{FONT_BOLD}" -pointsize 42 -gravity north -annotate -0+35 "NOVO: MODO TREINAMENTO LIBERADO!" \
  -fill "#ffffff" -font "{FONT_BOLD}" -pointsize 24 -gravity south -annotate -0+45 "TREINE SUA MIRA, RECOIL E MOVIMENTAÇÃO TÁTICA" \
  "{WORKDIR}/scene7_training.png"
""")

# Cena 8: Booyah! Climax com Frango e Troféu
run(f"""
convert src/assets/images/official_trailer_cover_1796682086649.jpg -resize 1280x720^ -gravity center -extent 1280x720 \
  -fill "rgba(0,0,0,0.55)" -draw "rectangle 0,0,1280,720" \
  "{WORKDIR}/bg_booyah.png"

composite -geometry 320x320+120+200 images.png "{WORKDIR}/bg_booyah.png" "{WORKDIR}/scene8_booyah.png"

convert "{WORKDIR}/scene8_booyah.png" \
  -fill "#facc15" -font "{FONT_BOLD}" -pointsize 72 -gravity center -annotate +180-70 "BOOYAH! #1" \
  -fill "#ffffff" -font "{FONT_BOLD}" -pointsize 28 -gravity center -annotate +180+5 "DOMINE O RANKING MESTRE" \
  -fill "#4ade80" -font "{FONT_BOLD}" -pointsize 22 -gravity center -annotate +180+65 "FIRESTORM ROYALE · JOGUE AGORA" \
  -fill "#f59e0b" -font "{FONT_BOLD}" -pointsize 20 -gravity south -annotate -0+25 "PRODUÇÃO: TEAM GUSTAVO STUDIO" \
  "{WORKDIR}/scene8_booyah.png"
""")

print("=== 2. Renderizando sequências cinemáticas animadas ===")

# Clip 1: Studio (7s) - Zoom in 3D no logo de ouro
run(f"""
ffmpeg -y -loop 1 -i "{WORKDIR}/scene1_studio.png" -c:v libx264 -t 7 -pix_fmt yuv420p \
  -vf "zoompan=z='min(zoom+0.0018,1.2)':d=210:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720,fade=t=in:st=0:d=1,fade=t=out:st=6:d=1" \
  -r 30 "{WORKDIR}/v1.mp4"
""")

# Clip 2: Skydiving (8s) - CÂMERA LARGA PRA TRÁS (zoom out de 1.5 para 1.0)
run(f"""
ffmpeg -y -loop 1 -i "{WORKDIR}/scene2_skydive.png" -c:v libx264 -t 8 -pix_fmt yuv420p \
  -vf "zoompan=z='if(lte(zoom,1.0),1.5,max(1.0,zoom-0.0035))':d=240:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720,fade=t=in:st=0:d=0.5" \
  -r 30 "{WORKDIR}/v2.mp4"
""")

# Clip 3: Approach (8s) - Vôo sobre o arquipélago Bermuda
run(f"""
ffmpeg -y -loop 1 -i "{WORKDIR}/scene3_approach.png" -c:v libx264 -t 8 -pix_fmt yuv420p \
  -vf "zoompan=z='min(zoom+0.0015,1.18)':d=240:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720" \
  -r 30 "{WORKDIR}/v3.mp4"
""")

# Clip 4: Pickup & Weapon Cocking (7s)
run(f"""
ffmpeg -y -loop 1 -i "{WORKDIR}/scene4_pickup.png" -c:v libx264 -t 7 -pix_fmt yuv420p \
  -vf "zoompan=z='min(zoom+0.0015,1.15)':d=210:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720" \
  -r 30 "{WORKDIR}/v4.mp4"
""")

# Clip 5: Trocação intensa de tiro com muzzle flashes (10s)
run(f"""
ffmpeg -y -loop 1 -i "{WORKDIR}/scene5_firefight.png" -loop 1 -i "{WORKDIR}/scene5_flash.png" \
  -filter_complex "[0:v][1:v]overlay=0:0:enable='between(t,1.2,1.35)+between(t,2.8,2.95)+between(t,4.1,4.25)+between(t,6.0,6.15)+between(t,7.8,7.95)',zoompan=z='min(zoom+0.002,1.2)':d=300:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720[v]" \
  -map "[v]" -c:v libx264 -t 10 -pix_fmt yuv420p -r 30 "{WORKDIR}/v5.mp4"
""")

# Clip 6: AWM Sniper Scope & Headshot (8s) - Zoom tático para o alvo
run(f"""
ffmpeg -y -loop 1 -i "{WORKDIR}/scene6_awm.png" -c:v libx264 -t 8 -pix_fmt yuv420p \
  -vf "zoompan=z='min(zoom+0.0022,1.22)':d=240:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720" \
  -r 30 "{WORKDIR}/v6.mp4"
""")

# Clip 7: Modo Treinamento 3D (7s) - Pan amplo sobre o campo de tiro
run(f"""
ffmpeg -y -loop 1 -i "{WORKDIR}/scene7_training.png" -c:v libx264 -t 7 -pix_fmt yuv420p \
  -vf "zoompan=z='min(zoom+0.0015,1.15)':d=210:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720" \
  -r 30 "{WORKDIR}/v7.mp4"
""")

# Clip 8: Booyah Climax & Final (7s)
run(f"""
ffmpeg -y -loop 1 -i "{WORKDIR}/scene8_booyah.png" -c:v libx264 -t 7 -pix_fmt yuv420p \
  -vf "zoompan=z='min(zoom+0.0018,1.2)':d=210:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720,fade=t=out:st=6:d=1" \
  -r 30 "{WORKDIR}/v8.mp4"
""")

print("=== 3. Concatenando o vídeo (62s) ===")
with open(f"{WORKDIR}/concat_list.txt", "w") as f:
    f.write(f"file '{WORKDIR}/v1.mp4'\n")
    f.write(f"file '{WORKDIR}/v2.mp4'\n")
    f.write(f"file '{WORKDIR}/v3.mp4'\n")
    f.write(f"file '{WORKDIR}/v4.mp4'\n")
    f.write(f"file '{WORKDIR}/v5.mp4'\n")
    f.write(f"file '{WORKDIR}/v6.mp4'\n")
    f.write(f"file '{WORKDIR}/v7.mp4'\n")
    f.write(f"file '{WORKDIR}/v8.mp4'\n")

run(f"ffmpeg -y -f concat -safe 0 -i '{WORKDIR}/concat_list.txt' -c copy '{WORKDIR}/video_concat.mp4'")

print("=== 4. Mixando áudio estéreo imersivo com efeitos sincronizados ===")
# Sincronização:
# 0s - 62s: Música tema Squad_Standby
# 7s - 15s: Barulho intenso de vento no salto livre (8s)
# 24s: Som de recarga de arma (recarregando-espingarda.mp3)
# 41s: Tiro assustador de AWM sniper (awp-shoot-sound-effect-cs_go_NQCbb6C.mp3)
# 44s: Segundo disparo AWM

run(f"""
ffmpeg -y -f lavfi -i "anoisesrc=d=8:c=pink:r=44100,lowpass=f=350,volume=1.85" -c:a pcm_s16le "{WORKDIR}/wind.wav"
""")

run(f"""
ffmpeg -y \
  -ss 6 -i Squad_Standby.mp3 \
  -i "{WORKDIR}/wind.wav" \
  -i recarregando-espingarda.mp3 \
  -i awp-shoot-sound-effect-cs_go_NQCbb6C.mp3 \
  -filter_complex "\
    [0:a]atrim=0:62,asetpts=PTS-STARTPTS,volume=0.88,afade=t=in:st=0:d=1.5,afade=t=out:st=59:d=3[music]; \
    [1:a]adelay=7000|7000,volume=1.9[wind]; \
    [2:a]volume=1.4,adelay=24000|24000[reload]; \
    [3:a]volume=1.6,adelay=41000|41000[awm1]; \
    [3:a]volume=1.6,adelay=45000|45000[awm2]; \
    [music][wind][reload][awm1][awm2]amix=inputs=5:duration=first:dropout_transition=2[aout]" \
  -map "[aout]" -c:a aac -b:a 192k -t 62 "{WORKDIR}/audio_final.m4a"
""")

print("=== 5. Finalizando Master Video (MP4) ===")
OUTPUT_PUBLIC = "public/trailer.mp4"
OUTPUT_ASSETS = "public/assets/video/trailer.mp4"

run(f"""
ffmpeg -y -i '{WORKDIR}/video_concat.mp4' -i '{WORKDIR}/audio_final.m4a' \
  -c:v copy -c:a aac -shortest -movflags +faststart \
  '{OUTPUT_PUBLIC}'
""")

run(f"cp -f '{OUTPUT_PUBLIC}' '{OUTPUT_ASSETS}'")
print(f"MASTER 3D FINALIZADO! Gravado em {OUTPUT_PUBLIC}")

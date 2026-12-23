# JustSticker

Kleine Web-App, die aus Bildern und kurzen Videos Sticker macht. Alles wird auf dem Gerät berechnet, es wird nichts hochgeladen.

Fremde Bausteine:
- `modelle/figuren_u8.onnx`: ormbg (Apache 2.0, Umwandlung: onnx-community/ormbg-ONNX), Gewichte für gezeichnete Figuren, Feen und Tiere nachtrainiert; dazu auch Fotos aus Open Images (CC BY 2.0)
- `modelle/vision_encoder_quantized*`, `modelle/wischen_u8.onnx`: SAM 2.1 Hiera Tiny von Meta (Apache 2.0), Umwandlung: onnx-community/sam2.1-hiera-tiny-ONNX. Der Masken-Teil (`wischen_u8`) ist nachtrainiert: ein Wisch wählt die ganze Figur samt Flügeln.
- `vendor/ort*`: ONNX Runtime Web (MIT)
- `vendor/webp_enc_simd*`: jSquash WebP / libwebp (Apache 2.0)

Die Lizenztexte liegen in `vendor/` (Apache 2.0 gilt auch für die Modelle).

## Designs

Die Hintergründe und Symbole in `theme/` und das Logo wurden mit ChatGPT erstellt. Neues Design: zwei Bilder ablegen, in `design.js` und `sw.js` eintragen.

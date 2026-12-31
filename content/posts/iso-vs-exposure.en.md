---
title: "Is Boosting ISO in-Camera Still Worth It?"
date: 2026-08-21T02:57:05+08:00
draft: false
slug: iso-vs-exposure
author:
  name: "Eleutherus Hēsychius Basiliī"
  link: "https://www.ehbasilii.com/"
description: "Compare a three-stop RAW push at ISO 800 with a shot at ISO 6400. Read noise curves and RAW channel values show where shadows improve and highlights clip."
keywords:
  - ISO
  - signal-to-noise ratio
  - sensor
  - multi-native ISO
  - dual conversion gain
  - read noise
  - analog gain
comment: true
weight: 0
tags:
  - ISO
  - sensor
  - photography
categories:
  - Tech
hiddenFromHomePage: false
hiddenFromSearch: false
hiddenFromRelated: false
hiddenFromFeed: false
summary: "The lens is wide open. A slower shutter would blur the pedestrian. Will ISO 6400 clean up the face in shadow without losing the lettering on the shop sign?"
---

The lens is wide open. Any slower and the person walking past the shop will blur. The sign is almost white and the face is in shadow. ISO 800 or 6400?

I used to say, “Shoot at 800 and push three stops later.” Now I want to know how much read noise this particular camera sheds between those settings.

## Where the three stops come from

Keep the light, aperture and shutter speed fixed. Shoot RAW at 800 and 6400. Add three stops to the first file because 6400 divided by 800 is eight. Use the same converter settings and match the midtones.

The expected photon count is the same. If I also slow the shutter from 1/1000 to 1/125 second, I collect eight times as much light. That can clean up the shadows and blur the pedestrian. It answers a different question.

## What amplification buys

An analog stage amplifies the signal and the noise already present. Noise introduced downstream misses that stage. Once I match brightness, downstream noise contributes less to the higher-gain image.

For independent noise sources, ignoring dark current, clipping and nonlinear processing, a simple model in electrons gives

`SNR ≈ N / √(N + r₁² + (r₂/G)²)`

N is the mean photoelectron count and also the numerical shot-noise variance. The RMS terms r₁ and r₂ represent input-referred noise before the stage and downstream noise referred to the input at unity gain, respectively. G is linear analog gain. **An eightfold ISO change does not establish an eightfold change in G.**

Suppose total input-referred read noise drops from 3 electrons RMS to 1. At 4 photoelectrons the SNR rises from about 1.11 to 1.79. At 400 it goes from 19.78 to 19.98. These are illustrative numbers, independent of the two ISO settings above.

## Reading the curve

Dual conversion gain (DCG) changes the voltage per electron. Analog amplification can follow, with digital scaling after analog-to-digital conversion. [Basler’s gain documentation](https://docs.baslerweb.com/gain) shows how implementations vary across its cameras. For my own camera I need data for that model.

On the [Photons to Photos input-referred read noise chart](https://www.photonstophotos.net/Charts/RN_e.htm), select the camera and compare 800, 6400 and the points between them. Check the symbols for scaling. Try both sides of any sharp drop. A flat section suggests little read-noise benefit from raising ISO there. It cannot establish that every intermediate step is digital. I treat approximate ISO invariance as a property of a range and a shooting mode.

## Back to the sign

1. Choose a static scene with bright lettering and shadow texture. Fix the camera, steady lighting, aperture, shutter speed, focus, shutter type and RAW bit depth. Disable auto ISO and take several frames per setting. Avoid flickering lights.
2. Use the same converter, white balance and tone curve. Disable adjustable noise reduction, sharpening and highlight reconstruction. Push the ISO 800 file three stops and fine-tune the midtones to match. Compare texture, color noise and banding in the shadows.
3. Inspect individual RAW channels for clipping. A white preview can be misleading. Higher gain can saturate downstream circuitry or the converter sooner. Once the pixel itself has saturated during charge collection, reducing downstream gain cannot recover the letters.

If 6400 cleans up the face and keeps the lettering, I use it. If the shadows look alike and only 800 saves the sign, I stay at 800. If neither works well, I try the first setting just past a drop in the noise curve.

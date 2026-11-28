# Photo Stack validation

## Local analysis

Ritagli starts review with individual photos and analyzes the current Album or incoming batch in the background. The worker uses the locally cached DINOv3 Base checkpoint, Apple MPS, and oriented sRGB previews up to 384 pixels on the long edge. It reads capture metadata before decoding pixels, processes only temporal candidates, and retains at most three descriptors while comparing frames. It uses one worker at a time and stops obsolete work when review closes or moves to another batch.

The Mac worker expects Homebrew's `uv` and Python 3.13, cached wheels for Pillow, NumPy, PyTorch and Transformers, and the cached `facebook/dinov3-vitb16-pretrain-lvd1689m` snapshot. No packages, weights, or photo files are transferred during review. If the worker cannot start, finish within two minutes, or read usable metadata from a photo, individual review stays available.

Precise adjacent capture times can be up to 500 ms apart over an eight-second candidate run. The ordinary visual check uses global cosine similarity of at least 0.82 and aligned local similarity of at least 0.60 against the previous and first frames. A strong local match of at least 0.85 to the adjacent frame can carry a continuous Burst through pose changes and pans. That rule also requires precise adjacent captures at most 250 ms apart, a known camera make and model, and consecutive filenames. Different camera identities and timestamps with different offset availability are evaluated on their own timelines.

## Fujifilm sample on Apple M4 Pro

| Local worker check | Result |
| --- | ---: |
| Memory installed | 24 GiB |
| JPEGs | 325 |
| Temporal candidates and decoded previews | 152 |
| Capture metadata phase | 0.11 s |
| Worker analysis after imports, including checkpoint load | 22.48 s |
| Process elapsed time including startup | 23.41 s |
| Worker peak resident memory | 502 MiB |
| Peak sampled MPS driver allocation | 393 MiB |
| Final Photo Stacks | 10 |
| Individual photos | 173 |

The first worker reproduced all 14 stack memberships from the Base prototype in 20.40 s. On visual inspection, the initial thresholds split three continuous sequences of 43, 38 and 19 photos. At those cuts, capture gaps were 120 to 240 ms and the subject and scene continued across the boundary. Across these sequences the minimum adjacent global match was 0.856 and the minimum local match was 0.873. The final rule kept each sequence in a single stack. The sample provides a targeted continuity check. Grouping accuracy over the full sample has yet to be labeled.

Peak resident memory is the worker process high-water mark. MPS memory is the highest driver allocation recorded after an inference. The two measurements describe different aspects of memory use.

## Packaged macOS review

An instrumented release build opened the same 325-photo Album in WKWebView across two runs. The first run used an empty app thumbnail cache and the second reused that cache after relaunch. Both used the offline checkpoint and dependencies already installed on the validation Mac.

| Packaged review measurement | Cold thumbnails | Warm thumbnails |
| --- | ---: | ---: |
| Review click to actionable controls | 12 ms | 11 ms |
| Review click to first decoded preview | 252 ms | 48 ms |
| Native analysis invocation to stack response | 20.48 s | 19.93 s |
| Navigation input to next frame, p95 over 20 actions during analysis | 17 ms | 17 ms |

Each run advanced through 20 distinct photos while analysis was pending. The app returned 10 stacks covering 152 photos and opened one of the returned stacks.

A separate release smoke check opened a 16-frame stack from that Album. Both comparison previews loaded in 894 ms. Both panes zoomed together, and both chosen frames remained in the Shortlist on return to Album review.

## Automated checks

The synthetic worker tests use the cached checkpoint on MPS. They verify fractional timestamps across a second boundary, identical photos taken hours apart, absent or invalid capture times, a visually different scene captured 100 ms later, an unreadable frame inside a run, and a continuous pan whose last frame differs from the first. The WebKit desktop workflow checks that navigation and Shortlist choices work while analysis is pending, that grouping preserves the current frame, and that unavailable and superseded analyses leave individual review usable.

To run the synthetic worker tests on the validation Mac, use the same cached package ranges as the app.

```sh
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1 \
HF_HUB_DISABLE_IMPLICIT_TOKEN=1 /opt/homebrew/bin/uv --no-config run \
  --offline --no-project --no-env-file --no-python-downloads \
  --python /opt/homebrew/opt/python@3.13/bin/python3.13 \
  --with 'pillow>=11,<13' --with 'numpy>=2,<3' --with 'torch>=2.8,<3' \
  --with 'transformers>=5,<6' python tests/photo-stack-analysis/test_worker.py
```

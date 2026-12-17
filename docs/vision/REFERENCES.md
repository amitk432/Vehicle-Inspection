# Technical references and evidence provenance

Research checked 12 December 2026 for architectural feasibility. These references justify candidate technologies, not validated model accuracy on supplied images. Pin exact versions and review all code/weights/dataset licenses at implementation; avoid automatic downloads of unapproved weights.

- PyTorch MPS backend: https://docs.pytorch.org/docs/main/notes/mps.html and Apple Metal https://developer.apple.com/metal/pytorch/ — Apple Silicon acceleration where supported; actual availability must be checked locally.
- ONNX Runtime CoreML provider: https://onnxruntime.ai/docs/execution-providers/CoreML-ExecutionProvider.html — optional compatible provider; CPU baseline and provider detection required.
- SQLite WAL: https://www.sqlite.org/wal.html — WAL requires same host, not a shared network filesystem.
- Watchdog: https://github.com/gorakhargosh/watchdog — use polling observer for CIFS and reconcile scans.
- OpenCV Zoo: https://github.com/opencv/opencv_zoo/ and NanoDet https://github.com/opencv/opencv_zoo/tree/main/models/object_detection_nanodet — candidate lightweight detector; repository Apache-2.0, verify individual artifacts/data.
- MMDetection: https://github.com/open-mmlab/mmdetection and RTMDet model zoo https://github.com/open-mmlab/mmdetection/tree/main/configs/rtmdet — tiny detector and instance segmentation candidates; exact export/backend and artifact licensing must be reviewed.
- MMDeploy support matrix: https://github.com/open-mmlab/mmdeploy/blob/main/docs/en/04-supported-codebases/mmdet.md — export support varies; use compatible ONNX graph, not assume native ops on M2.
- Apple Vision OCR: https://developer.apple.com/documentation/vision/vnrecognizetextrequest — local text recognition baseline, not a dedicated plate detector.
- PaddleOCR: https://github.com/PaddlePaddle/PaddleOCR — Apache-2.0 toolkit; verify selected runtime and checkpoint separately.
- CarDD project: https://cardd-ustc.github.io/ and license https://cardd-ustc.github.io/docs/CarDD_license.pdf — prior consent for research and separate authorization for commercial use including commercial testing; no use/redistribution without appropriate permission. Paper Wang, Li, Wu (2023), DOI 10.1109/TITS.2023.3258480.
- India DPDP Act: https://www.indiacode.nic.in/indiacode/handle/123456789/22037?view_type=browse and Ministry rules https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-Data-Protection-Rules-2025 — client privacy/legal owner to verify applicability, dates and obligations; no legal certification here.

Primary requirements: user confirmations in conversation, consolidated in DECISIONS.md. Primary image evidence: 20 named WebP and four earlier WhatsApp WebP attachments, inspected directly; measured values and SHA-256 in IMAGE_FEASIBILITY.md. No model inference or training executed in this documentation task. No original images bundled, for privacy and source rights.

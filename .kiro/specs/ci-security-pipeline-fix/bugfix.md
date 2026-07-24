# Bugfix Requirements Document

## Introduction

Pipeline CI/CD bảo mật thất bại sau khi commit mã nguồn. Pipeline gồm 4 giai đoạn tuần tự: Hadolint (quét Dockerfile), git-secrets (phát hiện bí mật bị commit), Grype (quét lỗ hổng container image), và Deploy (publish image lên ECR). Hiện tại ít nhất một giai đoạn đang thất bại, ngăn chặn quá trình deploy. Điều tra cho thấy vấn đề cốt lõi là file `backend/.env` chứa API keys thực tế đang được track trong Git, và Dockerfile cần được tạo cho dự án.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN pipeline CI/CD chạy giai đoạn git-secrets THEN hệ thống phát hiện API keys thực tế (OpenAI, Azure Speech, Groq, Mistral) trong file `backend/.env` đang được track trong repository và báo lỗi, dừng pipeline

1.2 WHEN pipeline CI/CD chạy giai đoạn Hadolint THEN hệ thống không tìm thấy Dockerfile trong repository và báo lỗi vì không có file để quét

1.3 WHEN pipeline CI/CD chạy giai đoạn Grype THEN hệ thống không thể build container image để quét lỗ hổng do thiếu Dockerfile, gây thất bại giai đoạn này

1.4 WHEN pipeline CI/CD chạy giai đoạn Deploy THEN hệ thống không thể publish image do các giai đoạn trước đó thất bại

### Expected Behavior (Correct)

2.1 WHEN pipeline CI/CD chạy giai đoạn git-secrets THEN hệ thống SHALL không phát hiện bí mật nào trong repository vì file `backend/.env` không được track bởi Git (chỉ tồn tại locally hoặc được inject qua CI/CD secrets)

2.2 WHEN pipeline CI/CD chạy giai đoạn Hadolint THEN hệ thống SHALL tìm thấy Dockerfile hợp lệ trong repository, quét thành công và không báo lỗi vi phạm best practices

2.3 WHEN pipeline CI/CD chạy giai đoạn Grype THEN hệ thống SHALL build được container image từ Dockerfile, quét lỗ hổng bảo mật thành công và báo cáo kết quả

2.4 WHEN pipeline CI/CD chạy giai đoạn Deploy THEN hệ thống SHALL publish image lên ECR thành công sau khi tất cả các giai đoạn kiểm tra bảo mật đã pass

### Unchanged Behavior (Regression Prevention)

3.1 WHEN ứng dụng backend chạy trên môi trường local THEN hệ thống SHALL CONTINUE TO đọc được các biến môi trường từ file `.env` local (không bị ảnh hưởng bởi việc bỏ track file khỏi Git)

3.2 WHEN ứng dụng backend được deploy qua pipeline CI/CD THEN hệ thống SHALL CONTINUE TO nhận các API keys và cấu hình thông qua environment variables được inject từ CI/CD secrets manager

3.3 WHEN pipeline CI/CD chạy với Dockerfile hợp lệ THEN hệ thống SHALL CONTINUE TO tuân thủ các cấu hình Hadolint đã được phê duyệt bởi team bảo mật (không thay đổi file cấu hình build trong repo riêng biệt)

3.4 WHEN container image được build và quét bởi Grype THEN hệ thống SHALL CONTINUE TO sử dụng image registry đã được phê duyệt theo cấu hình Hadolint hiện có

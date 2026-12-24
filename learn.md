# Kiến thức cần biết để học và build mylog

Danh sách này liệt kê những gì cần học để đọc hiểu, chạy và phát triển dự án. Mỗi mục có ghi chỗ trong repo để xem ví dụ thực tế. Công nghệ cụ thể lấy từ [`tech-stack.md`](tech-stack.md), `backend/pom.xml` và `package.json` của web/mobile.

Ký hiệu mức độ:
- **[Bắt buộc]**: cần để làm việc với phần đó.
- **[Nên biết]**: cần khi làm feature sâu hơn.
- **[Tùy phần]**: chỉ cần nếu bạn làm phần đó (ví dụ model AI).

---

## 0. Lộ trình gợi ý

1. Nền tảng chung (mục 1) và đọc hiểu sản phẩm (mục 2).
2. Chọn một phần để bắt đầu: backend (mục 3–6) **hoặc** web (mục 7) **hoặc** mobile (mục 8).
3. Chạy được toàn bộ local (mục 10), rồi làm một UC nhỏ theo spec từ đầu đến cuối.
4. Học AI/safety (mục 9) và bảo mật sâu (mục 5) khi đã quen luồng chính.

---

## 1. Nền tảng chung

- **[Bắt buộc] Git và quy trình PR**: branch, commit, rebase/merge, giải conflict, Pull Request. Repo không push thẳng vào `main`; mọi thay đổi đi qua PR.
- **[Bắt buộc] HTTP và REST**: method, status code, header, JSON, cookie, CORS.
- **[Bắt buộc] Dòng lệnh**: PowerShell/Bash, biến môi trường, file `.env`.
- **[Bắt buộc] Docker và Docker Compose**: image, container, volume, port, healthcheck. Xem [`backend/compose.yaml`](backend/compose.yaml).
- **[Nên biết] Markdown**: spec, ADR và tài liệu đều viết bằng Markdown.
- **[Nên biết] Đọc tài liệu tiếng Việt và tiếng Anh**: spec viết tiếng Việt; tên code, API và thư viện bằng tiếng Anh.

## 2. Hiểu sản phẩm và cách dự án được tổ chức

- **[Bắt buộc] Đọc spec trước khi code**: `spec/` là nguồn sự thật duy nhất về hành vi, business rule và API contract. Bắt đầu từ [`spec/mucluc.md`](spec/mucluc.md) và [`spec/README.md`](spec/README.md).
- **[Bắt buộc] Use case (UC) và business rule**: biết đọc một UC (actor, luồng chính, luồng phụ, điều kiện), mục "Trạng thái triển khai".
- **[Bắt buộc] Bối cảnh sản phẩm**: mylog là ứng dụng nhật ký và tự suy ngẫm, **không chẩn đoán hay điều trị**. Đọc [`mission.md`](mission.md), [`roadmap.md`](roadmap.md).
- **[Nên biết] ADR (Architecture Decision Record)**: lý do của các quyết định lớn, ở [`backend/docs/adr/`](backend/docs/adr/).
- **[Bắt buộc] Quy tắc làm việc trong repo**: [`AGENTS.md`](AGENTS.md) và `AGENTS.md` của từng thư mục.

## 3. Backend: Java và Spring Boot

Nằm ở [`backend/`](backend/). Đọc [`backend/README.md`](backend/README.md), [`backend/AGENTS.md`](backend/AGENTS.md), [`backend/docs/BACKEND_ARCHITECTURE.md`](backend/docs/BACKEND_ARCHITECTURE.md).

### 3.1 Java
- **[Bắt buộc] Java 21**: OOP, interface, generics, collections, exception, `Optional`, stream, lambda.
- **[Bắt buộc] Tính năng Java hiện đại**: `record`, `sealed` interface, pattern matching, `var`, text block.
- **[Nên biết] `java.time`**: `Instant`, `LocalDate`, `ZoneId`. Dự án lưu thời gian UTC và lưu kèm `local_date` + timezone cho "ngày" của người dùng.
- **[Nên biết] Concurrency cơ bản**: thread, executor, scheduled task (dùng cho worker).

### 3.2 Build
- **[Bắt buộc] Maven và Maven Wrapper** (`mvnw`, `mvnw.cmd`): `pom.xml`, dependency, plugin, profile, lệnh `test`, `package`, `spring-boot:run`.

### 3.3 Spring Boot 4.1
- **[Bắt buộc] Spring core**: IoC/Dependency Injection, bean, `@Configuration`, `@ConfigurationProperties`, profile (`application-local.yml`, `-test`, `-staging`, `-prod`, `-migrate`).
- **[Bắt buộc] Spring Web MVC**: `@RestController`, request/response DTO, `@Valid` với Bean Validation, xử lý lỗi tập trung (`@ControllerAdvice`).
- **[Bắt buộc] Spring Data JPA / Hibernate**: entity, repository, quan hệ, `@Transactional`, lazy/eager, N+1, native query.
- **[Bắt buộc] Spring Security**: filter chain, authentication vs authorization, OAuth2 Resource Server (xác thực JWT), method security.
- **[Nên biết] Spring Data Redis**: cache, rate limit, lock phân tán.
- **[Nên biết] Spring Mail**: gửi email qua SMTP (local dùng Mailpit tại `http://localhost:8025`).
- **[Nên biết] Actuator**: health check, metrics.
- **[Nên biết] springdoc-openapi**: tài liệu OpenAPI/Swagger UI tự sinh.

### 3.4 Kiến trúc backend
- **[Bắt buộc] Modular monolith theo feature**: mỗi module là `com.mylog.<feature>` (identity, journal, checkin, analysis, insight, knowledge, export, feedback, admin...).
- **[Bắt buộc] Layered / Hexagonal (ports & adapters)**: mỗi feature chia `api / application / domain / infrastructure`. Port nằm ở `application`, adapter (DB, OpenAI, Gemini, Cloudinary...) nằm ở `infrastructure`.
- **[Nên biết] ArchUnit**: test tự động kiểm tra ranh giới giữa các module và tầng.
- **[Nên biết] DDD cơ bản**: entity, value object, aggregate, invariant.

## 4. Database và lưu trữ

- **[Bắt buộc] SQL và PostgreSQL 17**: bảng, khóa, index, constraint, join, transaction, isolation level.
- **[Bắt buộc] Flyway migration**: file `V<n>__<tên>.sql` trong [`backend/src/main/resources/db/migration/`](backend/src/main/resources/db/migration/). **Migration đã áp dụng là bất biến**; mọi thay đổi schema là migration mới.
- **[Nên biết] Tính năng riêng của PostgreSQL**: `jsonb`, `FOR UPDATE SKIP LOCKED`, partial index, Row Level Security.
- **[Nên biết] pgvector**: kiểu `vector`, index HNSW/IVFFlat, tìm kiếm theo khoảng cách cosine (dùng cho RAG).
- **[Nên biết] Redis 8**: kiểu dữ liệu, TTL, `SET NX` để lock. Không dùng làm hàng đợi duy nhất cho dữ liệu quan trọng.
- **[Nên biết] Supabase**: PostgreSQL được host; dự án khóa Data API, chỉ backend truy cập DB (ADR-0008).
- **[Nên biết] Cloudinary**: upload ảnh, URL có chữ ký (ADR-0006).
- Tài liệu: [`backend/docs/DATABASE_OVERVIEW.md`](backend/docs/DATABASE_OVERVIEW.md), [`backend/docs/DATABASE_TABLES_EXPLAINED.md`](backend/docs/DATABASE_TABLES_EXPLAINED.md).

## 5. Bảo mật và quyền riêng tư

Dự án xử lý nội dung nhật ký và dữ liệu sức khỏe tinh thần, nên phần này quan trọng hơn thông thường.

- **[Bắt buộc] Xác thực**: băm mật khẩu bằng bcrypt, xác minh email, quên mật khẩu.
- **[Bắt buộc] JWT và refresh token**: access JWT sống 10 phút; refresh token ngẫu nhiên chỉ lưu hash, xoay vòng và phát hiện tái sử dụng (ADR-0001).
- **[Nên biết] OAuth 2.0 / OpenID Connect**: đăng nhập Google.
- **[Bắt buộc] Phân quyền**: RBAC (role, permission cho admin); mọi truy vấn dữ liệu cá nhân lọc theo `resourceId + currentUserId` (chống IDOR).
- **[Nên biết] Mã hóa**: AES-256-GCM, envelope encryption (data key + master key), HMAC để tra cứu trên dữ liệu đã mã hóa (ADR-0002).
- **[Nên biết] OWASP Top 10**: injection, XSS, CSRF, broken access control, cookie `httpOnly`/`Secure`/`SameSite`.
- **[Nên biết] Threat modeling**: xem [`backend/docs/M8_THREAT_MODEL.md`](backend/docs/M8_THREAT_MODEL.md).
- **[Bắt buộc] Thói quen an toàn dữ liệu**: không log hay commit nội dung nhật ký, email, token, mật khẩu, khóa, raw prompt/response, URL có chữ ký; chỉ dùng dữ liệu synthetic trong test.
- **[Nên biết] Consent**: quyền xử lý dữ liệu (`AI_PROCESSING`, `THINKING_PATTERNS`) được kiểm tra **tại lúc xử lý**, không chỉ lúc đưa vào hàng đợi.

## 6. Thiết kế API và hệ thống phân tán

- **[Bắt buộc] Quy ước API của dự án**: REST `/api/v1`, JSON camelCase, lỗi theo `application/problem+json` (RFC 9457).
- **[Nên biết] Optimistic concurrency**: `ETag` và `If-Match` khi cập nhật.
- **[Nên biết] Idempotency**: header `Idempotency-Key` cho request tạo mới.
- **[Nên biết] Cursor pagination** thay cho offset.
- **[Nên biết] Transactional outbox**: ghi sự kiện cùng transaction với dữ liệu, worker đọc ra xử lý; payload chỉ chứa id và version.
- **[Nên biết] Worker và job**: claim job bằng lease, retry, backoff, xử lý lỗi an toàn. Backend tách được chế độ API và worker.
- **[Nên biết] Eventual consistency**: phân tích AI chạy sau khi lưu bài, không nằm trên request path.

## 7. Web: Next.js

Nằm ở [`front-end/my-app-web/`](front-end/my-app-web/). Đọc `AGENTS.md`, `README.md`, [`design.md`](front-end/my-app-web/design.md) của web.

- **[Bắt buộc] HTML, CSS, JavaScript hiện đại (ES2020+)**: module, async/await, destructuring, fetch.
- **[Bắt buộc] TypeScript**: type, interface, union, generics, type narrowing.
- **[Bắt buộc] React 19**: component, props, state, hooks (`useState`, `useEffect`, `useMemo`, custom hook), context.
- **[Bắt buộc] Next.js 16 App Router**: thư mục `app/`, layout, route group `(app)`, Server Component vs Client Component (`"use client"`), Route Handler trong `app/api`.
- **[Bắt buộc] Mô hình BFF (Backend for Frontend)**: trình duyệt không gọi backend trực tiếp; route `/api` của Next.js làm proxy và giữ token trong cookie `httpOnly`.
- **[Bắt buộc] TanStack Query**: query, mutation, cache, invalidation.
- **[Bắt buộc] React Hook Form + Zod**: form và validate schema.
- **[Nên biết] Tailwind CSS 4**: utility class, responsive, dark mode.
- **[Nên biết] TipTap 3**: rich text editor; nội dung nhật ký lưu dạng JSON của TipTap (ProseMirror).
- **[Nên biết] Recharts**: biểu đồ xu hướng cảm xúc. **react-day-picker**: lịch.
- **[Nên biết] motion** (Framer Motion) và SVG: animation, mascot.
- **[Nên biết] i18next / react-i18next**: đa ngôn ngữ.
- **[Nên biết] Accessibility (a11y)**: semantic HTML, ARIA, điều hướng bằng bàn phím.
- **[Nên biết] Playwright**: test end-to-end (`npm run test:e2e`).
- **[Nên biết] ESLint**.
- Cấu trúc theo feature: `features/<feature>` (journal, checkin, insights, selfcare, knowledge, admin...).

## 8. Mobile: Expo / React Native

Nằm ở [`front-end/my-app-mobile/`](front-end/my-app-mobile/). Đọc `AGENTS.md`, `README.md`, `API_CONTRACT.md`, `STRUCTURE.md` của mobile.

- **[Bắt buộc] React Native 0.86**: `View`, `Text`, `StyleSheet`, Flexbox, khác biệt so với web DOM.
- **[Bắt buộc] Expo 57**: Expo Go, `expo start`, cấu hình `app.json`, chạy trên Android/iOS/web.
- **[Bắt buộc] expo-router**: điều hướng theo file (stack, tabs), deep link.
- **[Bắt buộc] expo-secure-store**: lưu token và bản nháp an toàn. Mobile gọi thẳng backend (không qua BFF như web).
- **[Nên biết] react-native-reanimated, gesture-handler**: animation và cử chỉ.
- **[Nên biết] expo-file-system, expo-sharing**: tải và chia sẻ file export.
- **[Nên biết] Safe area, nền tảng iOS/Android khác nhau**, Android emulator / thiết bị thật.
- **[Nên biết] Không áp quy ước Next.js cho mobile**: hai app có cấu trúc riêng.

## 9. AI, ML và safety

Đọc [`backend/docs/AI_ANALYSIS_GUIDE.md`](backend/docs/AI_ANALYSIS_GUIDE.md), [`backend/docs/SAFETY_SCREENING_FLOW.md`](backend/docs/SAFETY_SCREENING_FLOW.md), [`backend/docs/SAFETY_CLASSIFIER_MODEL_PLAN.md`](backend/docs/SAFETY_CLASSIFIER_MODEL_PLAN.md), ADR-0003, 0004, 0009.

### 9.1 Tích hợp LLM (phía backend)
- **[Nên biết] Gọi API của LLM provider**: OpenAI và Gemini; prompt, structured output (JSON), timeout, retry, giới hạn token, chi phí.
- **[Nên biết] Thiết kế provider qua port/adapter**: provider mặc định `none`, mọi tính năng AI tắt bằng cấu hình.
- **[Nên biết] RAG (Retrieval-Augmented Generation)**: embedding, chunking, lưu vector trong pgvector, truy xuất top-k, kho kiến thức phải qua bước duyệt. Xem `backend/docs/RAG_docs/`.
- **[Nên biết] Quyền riêng tư khi dùng AI**: tối thiểu dữ liệu gửi đi, consent, không log raw prompt/response.

### 9.2 Safety
- **[Nên biết] Safety nhiều lớp**: validate → luật soạn sẵn → classifier → policy có phiên bản; khi lỗi thì chọn hướng an toàn (fail-safe).
- **[Nên biết] Đánh giá classifier**: precision, recall, F1, ngưỡng (threshold), confusion matrix; với safety thì ưu tiên recall (bỏ sót nguy hiểm hơn báo nhầm).

### 9.3 Python và model (thư mục `safety-model/`, `emotion-model/`, `suicide_model/`, `recommend-model/`)
- **[Tùy phần] Python 3.11+**: venv, pip, `pyproject.toml`.
- **[Tùy phần] scikit-learn**: TF-IDF, Logistic Regression, pipeline, train/test split; lưu model bằng `joblib`. Xem [`safety-model/train.py`](safety-model/train.py).
- **[Tùy phần] FastAPI + uvicorn**: dựng dịch vụ inference cho backend gọi. Xem [`safety-model/serve.py`](safety-model/serve.py).
- **[Tùy phần] PyTorch và Hugging Face Transformers**: tokenizer, `AutoModelForSequenceClassification`, fine-tune.
- **[Tùy phần] NLP tiếng Việt**: PhoBERT, tách từ bằng underthesea (`học_sinh`); XLM-R/RoBERTa cho tiếng Anh.
- **[Tùy phần] Kỹ thuật train**: k-fold, ensemble, chọn ngưỡng, dữ liệu mất cân bằng; train trên Kaggle/Colab GPU.
- **[Tùy phần] Đạo đức dữ liệu**: model đã train **chưa được duyệt** để xử lý dữ liệu người dùng thật; chỉ thử bằng câu synthetic.

## 10. Hạ tầng, chạy local và vận hành

- **[Bắt buộc] Chạy local**: `docker compose up` để có PostgreSQL (pgvector), Redis, Mailpit; chạy backend với profile `local`; chạy web (`npm run dev`) và mobile (`npx expo start`).
- **[Bắt buộc] Cấu hình bằng biến môi trường**: `backend/.env` (đã gitignore), không commit secret.
- **[Nên biết] Seed dữ liệu demo**: `backend/scripts/seed-demo-journal.mjs` (cần Node.js), xem mục "Seed dữ liệu demo" trong `backend/README.md`.
- **[Nên biết] Dockerfile**: đóng gói backend và safety-model.
- **[Nên biết] Môi trường**: local / staging / prod; profile `migrate` chạy Flyway một lần trước khi deploy.
- **[Nên biết] Release và vận hành**: [`backend/docs/M8_RELEASE_RUNBOOK.md`](backend/docs/M8_RELEASE_RUNBOOK.md), health check, logging không chứa dữ liệu nhạy cảm.

## 11. Kiểm thử

- **[Bắt buộc] JUnit 5**: unit test, assertion, test lifecycle.
- **[Bắt buộc] Spring Boot Test**: `@SpringBootTest`, `@WebMvcTest`, `@DataJpaTest`, MockMvc, test security.
- **[Bắt buộc] Testcontainers**: chạy test với PostgreSQL thật trong Docker (dự án **không dùng H2**). Cần Docker đang chạy.
- **[Nên biết] Mockito**: mock dependency.
- **[Nên biết] ArchUnit**: test kiến trúc.
- **[Nên biết] OWASP dependency-check**: quét lỗ hổng thư viện.
- **[Nên biết] Playwright**: E2E cho web; script smoke API và Playwright trên Expo web cho mobile.
- **[Nên biết] Thiết kế test**: test theo UC trong spec, test phân quyền (người A không đọc được dữ liệu người B), test case lỗi.

## 12. Kiến thức miền (domain)

- **[Nên biết] Journaling và tự suy ngẫm**: check-in cảm xúc, nhãn cảm xúc, chủ đề.
- **[Nên biết] Khái niệm tâm lý cơ bản**: kiểu suy nghĩ (cognitive distortions trong CBT), self-compassion, mục tiêu/thói quen tự chăm sóc. Xem `backend/docs/THINKING_PATTERN_*.md`, `SELF_COMPASSION_FEATURE_PROPOSALS.md`.
- **[Bắt buộc] Ranh giới sản phẩm**: không chẩn đoán, không điều trị; khi có dấu hiệu nguy cơ thì hiển thị hướng dẫn an toàn và nguồn hỗ trợ đã duyệt (spec `08-safety`).
- **[Nên biết] Quyền dữ liệu của người dùng**: consent, export dữ liệu, xóa tài khoản (spec `12-export-deletion`).

---

## Checklist tự đánh giá

- [ ] Đọc được một UC trong `spec/` và chỉ ra code backend, web, mobile tương ứng.
- [ ] Chạy được Docker Compose, backend, web và đăng nhập bằng tài khoản seed.
- [ ] Viết được một migration Flyway mới và một API REST có validate, phân quyền, test Testcontainers.
- [ ] Giải thích được luồng đăng nhập: JWT, refresh token, cookie `httpOnly` qua BFF của web.
- [ ] Giải thích được luồng "lưu nhật ký → outbox → worker → safety → phân tích AI → hiển thị".
- [ ] Tạo được một màn hình web dùng TanStack Query + React Hook Form + Zod.
- [ ] Tạo được một màn hình mobile với expo-router gọi API backend.
- [ ] Biết những dữ liệu nào không được log hay commit, và vì sao.

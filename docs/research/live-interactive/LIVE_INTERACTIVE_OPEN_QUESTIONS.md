# LIVE_INTERACTIVE_OPEN_QUESTIONS.md

Вопросы владельцу продукта. У каждого — **рекомендуемый default**, чтобы не блокировать MVP.

---

### Q1. Нужны ли маски (segmentation) в первой версии?
**Default:** Нет. Только bbox. Маски — v2 после полевых кейсов с окклюзией/мелкими предметами.

### Q2. WebRTC (go2rtc) обязателен для MVP?
**Default:** Нет. MJPEG + ring достаточно для pause/annotate. WebRTC — опциональный low-latency preview в v1.

### Q3. Максимальная длительность evidence-клипа из live?
**Default:** 60 с (с pin ring и проверкой bytes). UI default 10–20 с; не 24/7 запись.

### Q4. Кто может отправлять в датасет / запускать train?
**Default:** Роли, которые уже могут писать annotations (owner/operator по текущему PIN/permissions). Отдельная роль — позже.

### Q5. Нужен ли multi-user real-time (двое размечают один live)?
**Default:** Нет в MVP. Optimistic UI + last-write с version/supersedes; conflict message.

### Q6. Хранить ли raw JPEG каждого размеченного кадра отдельно от capture?
**Default:** Да, короткий TTL frame_blob (или ссылка на capture meta), чтобы dataset не зависел от ring eviction.

### Q7. Action labels: фиксированный пресет или только user catalog?
**Default:** Поставлять generic action_classes (как сейчас в shared); пользователь редактирует. Никаких hardcoded «темперовка» в коде Live.

### Q8. Нужна ли коррекция track_id в MVP?
**Default:** Только «привязать annotation к существующему track_id из meta». Merge/split треков — v2.

### Q9. Экспорт: COCO, YOLO или оба?
**Default:** Оба в v1 (простые writers); COCO primary для bbox.

### Q10. Retention для live_annotations?
**Default:** Как у captures/clips (настройка days); drafts короче confirmed (например 14 / 90).

### Q11. Показывать ли model object boxes на live до паузы?
**Default:** Да, read-only overlay (если worker отдаёт objects). Клик на паузе → accept/edit.

### Q12. Минимальное разрешение stream для разметки?
**Default:** Не ниже process size (640×360); для fine bbox рекомендовать review_width ≥960 в settings.

### Q13. Нужен ли audio mark / subtitle в том же Live flow?
**Default:** Нет в MVP interactive video. Audio sessions уже отдельно; связка action↔audio — v1/v2.

### Q14. PWA offline: разметка без API?
**Default:** Нет. Queue offline drafts в IndexedDB — только если появится явный запрос; иначе online-only.

### Q15. Приоритет desktop vs mobile для первого спринта?
**Default:** Оба минимально (responsive stage + bottom bar). Не делать native-only жесты, ломающие desktop.

---

**Блокер только если:** отказ от normalized bbox, требование cloud inference, или требование full Premiere-like NLE в том же спринте — тогда scope пересмотреть.

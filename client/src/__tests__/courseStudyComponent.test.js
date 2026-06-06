/** @jest-environment jsdom */
import { ProgressTracker, CourseStudyComponent } from "../components/courseStudyComponent.js";
import apiService from "../services/apiService.js";
import fc from "fast-check";

jest.mock("../services/apiService.js", () => ({
  baseUrl: "http://mock-api",
  scanCourse: jest.fn(),
  getStatus: jest.fn(),
  generateLearningContent: jest.fn(),
}));

describe("CourseStudyComponent Property Tests", () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
  });
  
  // Property 4: Progress localStorage round-trip
  test("Property 4: Progress localStorage round-trip", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }), // folderId
        fc.array(
          fc.record({
            chapterId: fc.string({ minLength: 1 }),
            videoId: fc.string({ minLength: 1 }),
            jobId: fc.string({ minLength: 1 }),
          }),
          { minLength: 1, maxLength: 20 }
        ),
        (folderId, completedLessons) => {
          const tracker = new ProgressTracker(folderId);
          
          // Mark completed
          completedLessons.forEach(({ chapterId, videoId, jobId }) => {
            const key = `${chapterId}_${videoId}`;
            tracker.markCompleted(key, jobId);
          });
          
          // Create new tracker instance to force reading from localStorage
          const newTracker = new ProgressTracker(folderId);
          
          // Verify all saved lessons are completed and have correct jobId
          completedLessons.forEach(({ chapterId, videoId, jobId }) => {
            const key = `${chapterId}_${videoId}`;
            expect(newTracker.isCompleted(key)).toBe(true);
            expect(newTracker.getJobId(key)).toBe(jobId);
          });
        }
      )
    );
  });

  // Property 5: Progress bar ratio matches completion count
  test("Property 5: Progress bar ratio matches completion count", () => {
    // Set up elements
    document.body.innerHTML = `
      <div id="courseStudyLayout">
        <div class="course-study-sidebar">
          <span id="studyCourseName"></span>
          <button id="exitCourseModeBtn"></button>
          <div id="studyLessonList"></div>
        </div>
        <div class="course-study-main">
          <div id="studyWelcomeView"></div>
          <div id="studyProgressView">
            <div id="studyProgressFill"></div>
            <span id="studyProgressPercent"></span>
            <span id="studyProgressMessage"></span>
            <div id="studyProgressSteps"></div>
          </div>
          <div id="studyPlayerView">
            <span id="studyPlayerTitle"></span>
            <div id="studyVideoContainer"><video id="studyResultVideo"></video></div>
            <div id="studyAudioContainer"><audio id="studyResultAudio"></audio></div>
            <button id="studyDownloadBtn"></button>
            <button id="studyLearnBtn"></button>
            <div id="studyLearningContent"></div>
          </div>
        </div>
      </div>
    `;

    const component = new CourseStudyComponent();

    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }), // folderId
        fc.array(
          fc.record({
            chapter_id: fc.string({ minLength: 1 }),
            chapter_name: fc.string(),
            lessons: fc.array(
              fc.record({
                video_id: fc.string({ minLength: 1 }),
                video_name: fc.string(),
                srt_id: fc.string(),
                srt_name: fc.string(),
              }),
              { minLength: 1, maxLength: 5 }
            ),
          }),
          { minLength: 1, maxLength: 5 }
        ),
        fc.array(fc.nat()), // random indices to mark completed
        (folderId, chapters, completedIndices) => {
          localStorage.clear();
          component.folderId = folderId;
          component.chapters = chapters;
          component.progress = new ProgressTracker(folderId);

          // Get list of all lessons
          const allLessons = [];
          chapters.forEach(ch => {
            ch.lessons.forEach(ls => {
              allLessons.push({ chId: ch.chapter_id, videoId: ls.video_id });
            });
          });

          // Mark some completed
          let completedCount = 0;
          const markedKeys = new Set();
          completedIndices.forEach(idx => {
            if (allLessons.length > 0) {
              const lesson = allLessons[idx % allLessons.length];
              const key = `${lesson.chId}_${lesson.videoId}`;
              if (!markedKeys.has(key)) {
                markedKeys.add(key);
                component.progress.markCompleted(key, "job-123");
                completedCount++;
              }
            }
          });

          component.renderLessonTree();

          // Check summary counts
          const summaryText = document.getElementById("studySummaryCount").textContent;
          expect(summaryText).toContain(`${completedCount}/${allLessons.length}`);

          // Check progress fill
          const fillWidth = document.getElementById("studySidebarProgressFill").style.width;
          const expectedPercent = allLessons.length > 0 ? (completedCount / allLessons.length) * 100 : 0;
          expect(parseFloat(fillWidth)).toBeCloseTo(expectedPercent, 2);
        }
      )
    );
  });

  // Property 6: Auto-next navigation order
  test("Property 6: Auto-next navigation order", () => {
    document.body.innerHTML = `
      <div id="courseStudyLayout">
        <div class="course-study-sidebar">
          <span id="studyCourseName"></span>
          <button id="exitCourseModeBtn"></button>
          <div id="studyLessonList"></div>
        </div>
        <div class="course-study-main">
          <div id="studyWelcomeView"></div>
          <div id="studyProgressView">
            <div id="studyProgressFill"></div>
            <span id="studyProgressPercent"></span>
            <span id="studyProgressMessage"></span>
            <div id="studyProgressSteps"></div>
          </div>
          <div id="studyPlayerView">
            <span id="studyPlayerTitle"></span>
            <div id="studyVideoContainer"><video id="studyResultVideo"></video></div>
            <div id="studyAudioContainer"><audio id="studyResultAudio"></audio></div>
            <button id="studyDownloadBtn"></button>
            <button id="studyLearnBtn"></button>
            <div id="studyLearningContent"></div>
          </div>
        </div>
      </div>
    `;

    const component = new CourseStudyComponent();

    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }), // folderId
        fc.array(
          fc.record({
            chapter_id: fc.string({ minLength: 1 }),
            chapter_name: fc.string(),
            lessons: fc.array(
              fc.record({
                video_id: fc.string({ minLength: 1 }),
                video_name: fc.string(),
                srt_id: fc.string(),
                srt_name: fc.string(),
              }),
              { minLength: 1, maxLength: 5 }
            ),
          }),
          { minLength: 2, maxLength: 5 }
        ),
        (folderId, chapters) => {
          component.folderId = folderId;
          component.chapters = chapters;
          component.progress = new ProgressTracker(folderId);
          component.hasMore = false; // simplify test to not trigger loadMore

          const selectSpy = jest.spyOn(component, "selectLesson").mockImplementation(() => {});

          // Navigation from first lesson to second lesson (if exists) in first chapter
          const ch1 = chapters[0];
          if (ch1.lessons.length > 1) {
            component.activeLesson = { chapterId: ch1.chapter_id, lesson: ch1.lessons[0] };
            component.playNextLesson();
            expect(selectSpy).toHaveBeenLastCalledWith(ch1.chapter_id, ch1.lessons[1]);
          }

          // Navigation from last lesson of chapter i to first lesson of chapter i+1
          const ch2 = chapters[1];
          if (ch2.lessons.length > 0) {
            component.activeLesson = { chapterId: ch1.chapter_id, lesson: ch1.lessons[ch1.lessons.length - 1] };
            component.playNextLesson();
            expect(selectSpy).toHaveBeenLastCalledWith(ch2.chapter_id, ch2.lessons[0]);
          }

          selectSpy.mockRestore();
        }
      )
    );
  });

  // Property 8: Load-more calls use correct next_offset
  test("Property 8: Load-more calls use correct next_offset", async () => {
    document.body.innerHTML = `
      <div id="courseStudyLayout">
        <div class="course-study-sidebar">
          <span id="studyCourseName"></span>
          <button id="exitCourseModeBtn"></button>
          <div id="studyLessonList"></div>
        </div>
        <div class="course-study-main">
          <div id="studyWelcomeView"></div>
          <div id="studyProgressView">
            <div id="studyProgressFill"></div>
            <span id="studyProgressPercent"></span>
            <span id="studyProgressMessage"></span>
            <div id="studyProgressSteps"></div>
          </div>
          <div id="studyPlayerView">
            <span id="studyPlayerTitle"></span>
            <div id="studyVideoContainer"><video id="studyResultVideo"></video></div>
            <div id="studyAudioContainer"><audio id="studyResultAudio"></audio></div>
            <button id="studyDownloadBtn"></button>
            <button id="studyLearnBtn"></button>
            <div id="studyLearningContent"></div>
          </div>
        </div>
      </div>
    `;

    const component = new CourseStudyComponent();

    // Mock scanCourse API response
    apiService.scanCourse.mockResolvedValue({
      chapters: [],
      total_chapters: 5,
      next_offset: 2,
      has_more: true,
    });

    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1 }), // folderId
        fc.nat(10), // nextOffset
        async (folderId, nextOffset) => {
          component.folderId = folderId;
          component.nextOffset = nextOffset;
          component.hasMore = true;
          component.isLoadingMore = false;

          apiService.scanCourse.mockClear();
          apiService.scanCourse.mockResolvedValue({
            chapters: [],
            total_chapters: 10,
            next_offset: nextOffset + 1,
            has_more: true,
          });

          await component.loadMoreChapters();

          expect(apiService.scanCourse).toHaveBeenCalledWith(folderId, nextOffset, 1);
        }
      )
    );
  });
});

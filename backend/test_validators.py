from utils.validators import is_vietnamese_srt


def test_english_youtube_video_filename_is_not_vietnamese():
    assert not is_vietnamese_srt("youtube_video.en.srt")


def test_vietnamese_language_suffixes_are_detected():
    vietnamese_names = (
        "youtube_video_vi.srt",
        "youtube_video_vn.srt",
        "youtube_video.vi.srt",
        "youtube_video.vn.srt",
        "vi.srt",
        "vn.srt",
    )

    assert all(is_vietnamese_srt(name) for name in vietnamese_names)


def test_unrelated_vi_substring_is_not_a_language_suffix():
    assert not is_vietnamese_srt("video.srt")
    assert not is_vietnamese_srt("interview.en.srt")
    assert not is_vietnamese_srt("youtube_video.mp4")

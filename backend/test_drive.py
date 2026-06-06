import sys
import os
import asyncio
from unittest.mock import patch
import pytest
from hypothesis import given, settings, strategies as st

# Ensure backend directory is in path
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from routers.drive import find_matching_srt, scan_course, scan_single_chapter

# Property 2: srt matching prefers _vi/_vn suffix
@given(
    video_name=st.from_regex(r'[A-Za-z0-9 _-]{3,30}', fullmatch=True),
    srt_suffix=st.sampled_from(['_vi', '_vn', 'vi.srt', 'vn.srt'])
)
@settings(deadline=None)
def test_srt_matching_prefers_vietnamese(video_name, srt_suffix):
    video_file = f"{video_name}.mp4"
    generic_srt_name = f"{video_name}.srt"
    
    if srt_suffix.endswith(".srt"):
        vi_srt_name = f"{video_name}.{srt_suffix}"
    else:
        vi_srt_name = f"{video_name}{srt_suffix}.srt"
        
    srts = [
        {'id': 'generic', 'name': generic_srt_name},
        {'id': 'vi', 'name': vi_srt_name}
    ]
    
    result = find_matching_srt(video_file, srts)
    assert result is not None
    assert result['id'] == 'vi'


# Property 3: pagination metadata correctness
@given(
    total=st.integers(min_value=0, max_value=50),
    offset=st.integers(min_value=0, max_value=50),
    limit=st.integers(min_value=1, max_value=10)
)
@settings(deadline=None)
def test_pagination_metadata_correctness(total, offset, limit):
    chapter_files = [
        {"id": "video_id", "name": "lesson1.mp4", "mimeType": "video/mp4"},
        {"id": "srt_id", "name": "lesson1.srt", "mimeType": "application/x-subrip"}
    ]
    
    def mock_list_files(folder_id):
        if folder_id == "parent_folder":
            return [
                {
                    "id": f"folder_{i}",
                    "name": f"Chapter {i}",
                    "mimeType": "application/vnd.google-apps.folder"
                }
                for i in range(total)
            ]
        elif folder_id.startswith("folder_"):
            return chapter_files
        return []

    with patch("routers.drive.GoogleDriveManager.is_authenticated", return_value=True), \
         patch("routers.drive.GoogleDriveManager.list_files", side_effect=mock_list_files):
        
        response = asyncio.run(scan_course(
            folder_id="parent_folder",
            offset=offset,
            limit=limit
        ))
        
        expected_chapters_sliced = min(limit, max(0, total - offset))
        assert response.total_chapters == total
        assert response.has_more == ((offset + limit) < total)
        assert response.next_offset == offset + expected_chapters_sliced
        assert len(response.chapters) == expected_chapters_sliced


# Property 7: lazy loading scans only paged chapters
@given(
    total_chapters=st.integers(min_value=1, max_value=20),
    offset=st.integers(min_value=0, max_value=19),
    limit=st.integers(min_value=1, max_value=10)
)
@settings(deadline=None)
def test_scan_calls_only_paged_chapters(total_chapters, offset, limit):
    chapter_files = [
        {"id": "video_id", "name": "lesson1.mp4", "mimeType": "video/mp4"},
    ]
    
    call_log = []
    
    def mock_list_files(folder_id):
        call_log.append(folder_id)
        if folder_id == "parent_folder":
            return [
                {
                    "id": f"folder_{i}",
                    "name": f"Chapter {i}",
                    "mimeType": "application/vnd.google-apps.folder"
                }
                for i in range(total_chapters)
            ]
        return chapter_files

    with patch("routers.drive.GoogleDriveManager.is_authenticated", return_value=True), \
         patch("routers.drive.GoogleDriveManager.list_files", side_effect=mock_list_files):
        
        response = asyncio.run(scan_course(
            folder_id="parent_folder",
            offset=offset,
            limit=limit
        ))
        
        expected_paged = min(limit, max(0, total_chapters - offset))
        assert len(call_log) == 1 + expected_paged
        
        subfolder_calls = call_log[1:]
        expected_folder_ids = [f"folder_{i}" for i in range(offset, offset + expected_paged)]
        assert sorted(subfolder_calls) == sorted(expected_folder_ids)

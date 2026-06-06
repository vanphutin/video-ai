import sys
import asyncio
from pathlib import Path
sys.path.append(str(Path(__file__).parent))

from services.ai_rewriter import (
    load_it_terms_json,
    load_it_terms_for_topic,
    detect_topic,
    auto_replace_it_terms,
    get_all_preserve_terms
)

def test_json_structure():
    print("[TEST] Loading IT Terms JSON structure...")
    data = load_it_terms_json()
    assert "topics" in data, "JSON structure must contain 'topics' key"
    assert "general" in data["topics"], "'general' topic must be present in topics"
    assert "docker" in data["topics"], "'docker' topic must be present in topics"
    print("[SUCCESS] JSON structure verified.")

def test_topic_detection():
    print("[TEST] Verifying topic detection...")
    cases = [
        ("docker_tutorial_lesson_1.mp4", "Now we build a docker image", "docker"),
        ("kubernetes_deploying_pods.mp4", "Let's check the pods in our k8s cluster", "k8s"),
        ("introduction_to_python.mp4", "Writing a basic python script with pip", "python"),
        ("generic_database_lecture.mp4", "We will connect to the database", "general"),
    ]
    for filename, text, expected_topic in cases:
        detected = detect_topic(filename, text)
        print(f"  File: {filename:<32} Sub: {text:<40} -> Detected: {detected:<8} (Expected: {expected_topic})")
        assert detected == expected_topic, f"Topic detection failed for: {filename}"
    print("[SUCCESS] Topic detection verified.")

def test_topic_loading_and_replacement():
    print("[TEST] Verifying topic loading and replacement...")
    
    # 1. Test "docker" topic mapping load
    docker_mapping, docker_preserve = load_it_terms_for_topic("docker")
    # Must contain docker-specific terms and general terms
    assert "hình ảnh" in docker_mapping, "'hình ảnh' mapping should exist in docker topic"
    assert docker_mapping["hình ảnh"] == "image"
    assert "máy chủ phụ trợ" in docker_mapping, "'máy chủ phụ trợ' from general topic should be merged"
    
    # Test case-insensitivity and replacement with docker mapping
    input_text = "Giờ mình tạo một hình ảnh docker mới chạy ở máy chủ phụ trợ"
    # "hình ảnh" -> "image", "máy chủ phụ trợ" -> "backend server"
    expected = "Giờ mình tạo một image docker mới chạy ở backend server"
    output = auto_replace_it_terms(input_text, docker_mapping)
    print(f"  Docker Input:  {input_text}")
    print(f"  Docker Output: {output}")
    assert output.lower() == expected.lower(), f"Replacement failed for docker mapping. Output: {output}"

    # 2. Test "general" topic (should not contain docker mappings like "hình ảnh" -> "image")
    general_mapping, general_preserve = load_it_terms_for_topic("general")
    assert "hình ảnh" not in general_mapping, "'hình ảnh' mapping should NOT exist in general topic"
    
    input_text_general = "Giờ mình tạo một hình ảnh chạy ở máy chủ phụ trợ"
    # "hình ảnh" is NOT replaced, but "máy chủ phụ trợ" IS replaced
    expected_general = "Giờ mình tạo một hình ảnh chạy ở backend server"
    output_general = auto_replace_it_terms(input_text_general, general_mapping)
    print(f"  General Input:  {input_text_general}")
    print(f"  General Output: {output_general}")
    assert output_general.lower() == expected_general.lower(), f"Replacement failed for general mapping. Output: {output_general}"

    print("[SUCCESS] Topic loading and replacement verified.")

def test_get_all_preserve_terms():
    print("[TEST] Verifying get_all_preserve_terms...")
    all_preserve = get_all_preserve_terms()
    assert len(all_preserve) > 0
    # Must contain terms from both general and docker topics
    assert "docker" in all_preserve, "'docker' should be in all preserve terms"
    assert "terminal" in all_preserve, "'terminal' should be in all preserve terms"
    print(f"[SUCCESS] Retrieved {len(all_preserve)} preserve terms successfully.")

if __name__ == "__main__":
    try:
        test_json_structure()
        test_topic_detection()
        test_topic_loading_and_replacement()
        test_get_all_preserve_terms()
        print("\n[ALL TOPIC-BASED IT TERMS TESTS PASSED SUCCESSFULLY!]")
    except AssertionError as e:
        print(f"\n[TEST FAILED] Assertion failed: {e}")
        sys.exit(1)
    except Exception as e:
        print(f"\n[TEST FAILED] Unexpected error: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

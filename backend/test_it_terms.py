import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))

from services.ai_rewriter import (
    auto_replace_it_terms,
    detect_topic,
    find_terms_in_text,
    load_it_terms_for_topic,
    validate_preserved_terms,
    validate_translated_line,
)
from services.it_term_discovery import detect_terms_local
from services.speech_utils import inject_ssml_pauses, wrap_english_technical_terms_for_ssml


def test_topic_detection():
    cases = [
        ("docker_tutorial_lesson_1.mp4", "Now we build a docker image", "docker"),
        ("kubernetes_deploying_pods.mp4", "Let's check the pods in our k8s cluster", "k8s"),
        ("intro_to_nestjs.mp4", "Create a controller and provider in NestJS", "nestjs"),
        ("introduction_to_python.mp4", "Writing a basic python script with pip", "python"),
        ("generic_database_lecture.mp4", "We will connect to the database", "general"),
    ]
    for filename, text, expected_topic in cases:
        assert detect_topic(filename, text) == expected_topic


def test_dynamic_term_discovery_keeps_new_it_terms():
    subtitles = [
        {
            "index": 1,
            "text": "Open server.ts and add a NestJS provider before running npm install.",
            "start_ms": 0,
            "end_ms": 1000,
        },
        {
            "index": 2,
            "text": "Then inspect Pods, Container image tags, and the deployment status.",
            "start_ms": 1000,
            "end_ms": 2000,
        },
    ]
    glossary = detect_terms_local("NestJS Kubernetes lesson", subtitles)
    terms_lower = {term.lower() for term in glossary["preserved_terms"]}
    for expected in ["server.ts", "nestjs", "provider", "npm install", "pods", "container", "image", "deployment"]:
        assert expected in terms_lower


def test_bad_translation_mapping_and_validation():
    mapping, preserve = load_it_terms_for_topic("k8s")
    output = auto_replace_it_terms("Các nhóm sẽ dùng hình ảnh mới trong triển khai này", mapping)
    assert "pod" in output.lower()
    assert "image" in output.lower()
    assert "deployment" in output.lower()

    preserve_terms = ["Pods", "Container", "image", "deployment"]
    source = "Check Pods and update the Container image before deployment."
    bad_output = "Kiểm tra nhóm và cập nhật thùng chứa hình ảnh trước khi triển khai."
    good_output = "Kiểm tra Pods và cập nhật Container image trước khi deployment."
    assert validate_preserved_terms(source, bad_output, preserve_terms)
    assert validate_preserved_terms(source, good_output, preserve_terms) is None
    assert find_terms_in_text(source, preserve_terms)


def test_ssml_wraps_dynamic_terms_without_breaking_code_tokens():
    text = "Mở server.ts rồi chạy npm install để kiểm tra API."
    paused = inject_ssml_pauses(text)
    assert "server.ts" in paused

    ssml_body = wrap_english_technical_terms_for_ssml(paused, ["server.ts", "npm install", "API"])
    assert '<lang xml:lang="en-US">server.ts</lang>' in ssml_body
    assert '<lang xml:lang="en-US">npm install</lang>' in ssml_body
    assert '<lang xml:lang="en-US">API</lang>' in ssml_body
    assert "server.<break" not in ssml_body


def test_validate_translated_line_technical_bypass():
    from services.tts_engine import detect_language
    
    # 1. Purely technical/preserved terms should pass even if detected as english
    assert validate_translated_line("Type ORM.", "Type ORM.", "en", detect_language) is None
    assert validate_translated_line("Entity.", "Entity.", "en", detect_language) is None
    assert validate_translated_line("Repository user.", "Repository user.", "en", detect_language) is None
    
    # 2. Conversational/grammatical English sentences should still fail language validation
    assert validate_translated_line("We put together our users controller.", "We put together our users controller.", "en", detect_language) == "translation does not look Vietnamese"
    
    # 3. Standard Vietnamese translations should pass language validation
    assert validate_translated_line("We put together our users controller.", "Chúng ta cùng thiết lập users controller.", "en", detect_language) is None



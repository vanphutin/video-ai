from services.ai_rewriter import (
    _is_provider_access_error,
    _is_rate_limit_error,
    restore_missing_preserved_terms,
    validate_preserved_terms,
)


def test_recognizes_provider_rate_limit_errors():
    error = Exception(
        "Error code: 429 - {'code': 'rate_limit_exceeded', "
        "'message': 'Rate limit exceeded.'}"
    )
    assert _is_rate_limit_error(error)


def test_does_not_treat_unrelated_api_errors_as_rate_limits():
    assert not _is_rate_limit_error(Exception("Error code: 500 - internal error"))


def test_recognizes_provider_block_as_permanent_access_error():
    assert _is_provider_access_error(Exception("Your request was blocked."))
    assert _is_provider_access_error(Exception("Error code: 403 - Permission denied"))


def test_does_not_treat_transient_server_error_as_access_error():
    assert not _is_provider_access_error(Exception("Error code: 500 - internal error"))


def test_restores_dropped_multiword_it_term_without_using_english_source_as_fallback():
    source = "We will discuss NestJS microservice architecture next."
    translated = "Tiếp theo mình sẽ nói về kiến trúc này."
    terms = ["NestJS microservice architecture"]

    repaired = restore_missing_preserved_terms(source, translated, terms)

    assert repaired == (
        "Tiếp theo mình sẽ nói về kiến trúc này "
        "(NestJS microservice architecture)"
    )
    assert validate_preserved_terms(source, repaired, terms) is None

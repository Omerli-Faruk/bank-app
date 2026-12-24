from conftest import assert_error, data


def test_health(anonymous, backend):
    name = {"go": "go", "py": "python"}[backend]
    assert data(anonymous.get("/health")) == {"backend": name}


def test_unknown_address(anonymous):
    assert_error(anonymous.get("/no-such-page"), 404, "not_found")


def test_every_response_has_its_own_request_id(anonymous):
    responses = [anonymous.get("/health"), anonymous.get("/health"), anonymous.get("/no-such-page")]
    ids = {response.headers["X-Request-ID"] for response in responses}
    assert len(ids) == 3

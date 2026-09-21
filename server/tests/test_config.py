from recurly.config import read_dotenv


def test_read_dotenv_skips_comments_trims_quotes_and_inline_notes(tmp_path):
    f = tmp_path / ".env"
    f.write_text('# a comment\n\nRECURLY_DATA_DIR="/var/lib/recurly"\nRECURLY_PORT = 9000\nnot a pair\nRECURLY_ALLOW_SIGNUPS=false # trailing text stays\n')
    got = read_dotenv(f)
    assert got["RECURLY_DATA_DIR"] == "/var/lib/recurly"
    assert got["RECURLY_PORT"] == "9000"
    assert "not a pair" not in got
    assert got["RECURLY_ALLOW_SIGNUPS"] == "false"

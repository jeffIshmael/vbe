"""Makes one game from start to finish and always tells the site how it ended."""
from llm import Stop
from report import Cancelled, Report
from team import Team


def run(job: dict, key: str, cut, drive, photo):
    report = Report(job["callback"], key, job["id"])
    team = Team(job, cut, drive, photo, report.step)
    try:
        report.done(team.make())
    except Cancelled:
        print("The site stopped this game")
    except Stop as e:
        report.failed(str(e), team.ai.cost)
    except Exception as e:  # anything else is our own mistake: log it, and give the player a plain answer
        import traceback
        traceback.print_exc()
        report.failed("Something went wrong on our side.", team.ai.cost)

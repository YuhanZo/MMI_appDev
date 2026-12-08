"""Sample community posts, so the community isn't empty in a demo or on a fresh database.

A pinned "About the Community" post explains what to post and the rules. The rest are
written for this project in the style of public interview experiences and student
questions; none is copied from a real post, and none names an actual question. Their
authors are accounts named sample-..., which can't sign in, shown (as everyone is) by a
Profile-style label instead of a name.

    python -m app.community.samples           # add them (once; running again adds nothing)
    python -m app.community.samples --remove  # remove the sample accounts and everything they posted
"""

import secrets
import sys
from datetime import datetime, timedelta, timezone

from sqlalchemy import Engine, delete, select
from sqlalchemy.orm import Session

from app.auth.models import AuthSession, User
from app.auth.passwords import hash_password
from app.community.models import CommunityComment, CommunityPost, CommunityVote
from app.community.router import _title_and_rest

# Sample account -> how it is shown.
AUTHORS = {
    "sample-moderator": "Community moderator",
    "sample-alex": "Software Engineer Intern · The Ohio State University",
    "sample-priya": "Software Engineer · University of Michigan",
    "sample-jordan": "Computer Science and Engineering",
    "sample-mei": "Data Analyst Intern · Purdue University",
    "sample-sam": "Anonymous",
}

ABOUT = (
    "About the Community: read this before posting\n"
    "This is where students share what interviewing is really like. Post in the section "
    "that fits: Interview Experiences, Questions, or Experience.\n\n"
    "A few rules:\n"
    "1. Share the process, not the questions. Describe what was covered in general terms; "
    "never post an exact question, test content, or anything you agreed to keep confidential "
    "(for example under an NDA).\n"
    "2. No names or contact details of interviewers or other candidates.\n"
    "3. Be kind. Mark posts that helped you as Helpful so others find them.\n"
    "4. Report posts that break these rules; moderators will hide them.\n\n"
    "You're shown by your username, or as Anonymous if you choose when posting. Anonymous hides "
    "you from other members, not from the site's admins."
)

# (author, days ago, section, text: the first line is the title)
POSTS: list[tuple[str, int, str, str]] = [
    ("sample-alex", 2, "interview",
     "Amazon SDE intern: OA, then one 45-minute final (got the offer)\n"
     "Applied online in September. The OA was two medium coding problems plus a short "
     "work-style survey.\n\nThe final was one interview: about 20 minutes of behavioral "
     "questions, then a data-structures problem in a shared editor. The interviewer cared a "
     "lot about trade-offs.\n\nTip: have two or three stories ready that you can bend toward "
     "the Leadership Principles (ownership, deliver results, learn and be curious)."),
    ("sample-priya", 5, "interview",
     "Google SWE intern: two technical rounds, now in team matching\n"
     "Two 45-minute technical interviews on the same day, no behavioral round. Both went "
     "straight to a problem (one on intervals, one on trees), asked for complexity, then "
     "changed the constraints.\n\nTalk out loud the whole time; my second interviewer gave a "
     "hint as soon as I said where I was stuck."),
    ("sample-jordan", 9, "interview",
     "JPMorgan Chase SEP (Columbus): online test, video interview, then a hackathon\n"
     "Online coding test first (two easy-medium problems), then a recorded video interview "
     "with behavioral questions and a timer for each answer.\n\nInstead of a regular final I "
     "was invited to their hackathon: a day building something for a nonprofit in a team, "
     "with engineers watching how you work together. Offer came about two weeks later."),
    ("sample-mei", 12, "interview",
     "Nationwide SWE intern: two short video calls\n"
     "Met them at the career fair. First call was behavioral with a recruiter; the second "
     "was with two engineers, mostly about my resume projects plus some web and database "
     "basics, talked through without an editor.\n\nKnow your own projects well; that was "
     "most of it."),
    ("sample-sam", 16, "interview",
     "Microsoft new grad: three back-to-back rounds (rejected)\n"
     "Three 45-minute interviews in one afternoon, each with ten minutes of behavioral "
     "questions and then a problem. The last one was more design than code.\n\nI ran out of "
     "time on a follow-up. The feedback said communication was good; I need to finish faster."),
    ("sample-priya", 20, "interview",
     "Capital One tech intern: Power Day\n"
     "After an online coding test, the Power Day was three interviews: behavioral, a case "
     "interview (a product problem you talk through), and a technical one.\n\nThe case "
     "interview was the one I didn't expect. Practice thinking out loud about a business "
     "problem, not just code."),
    ("sample-jordan", 3, "question",
     "Is a two-page resume too long for internships?\n"
     "I have two internships and three projects and everything feels important. Career "
     "services said one page, but friends with two pages got interviews. What did you do?"),
    ("sample-mei", 6, "question",
     "How much LeetCode before the Amazon OA?\n"
     "My OA link expires in a week. I've done about 60 problems, mostly easy. Focus on "
     "mediums, or on the work-style part?"),
    ("sample-alex", 8, "experience",
     "What actually helped me prepare (after 40 applications)\n"
     "1. Five stories (team conflict, failure, tight deadline, learning fast, leading "
     "something), practiced out loud until each fit in two minutes.\n"
     "2. Problems by topic instead of at random, redoing the ones I missed a week later.\n"
     "3. Mock interviews: explaining while typing only got better with practice.\n\n"
     "What didn't help: reading solutions without writing them myself."),
    ("sample-sam", 14, "experience",
     "Rejected after the final round, and what I'm changing\n"
     "I thought it went fine, but I ran out of time twice. Next cycle I'm timing myself: "
     "5 minutes to clarify and plan, 20 to code, 5 to test."),
]

# (post index, author, text)
COMMENTS = [
    (0, "sample-priya", "Thanks! Did they ask follow-ups after the coding part?"),
    (0, "sample-alex", "Yes, how it would change at a larger scale. Talking it through was enough."),
    (6, "sample-sam", "One page. Recruiters skim; put the two internships first and cut older projects."),
    (6, "sample-priya", "I went to one page and got more replies, for what it's worth."),
    (7, "sample-alex", "Mediums on arrays, strings and hash maps. The work-style part is short."),
    (9, "sample-mei", "Same thing happened to me. Timing myself helped a lot."),
]

# Views per post, by index (the About post has its own).
VIEWS = [214, 388, 156, 97, 241, 132, 176, 120, 305, 143]
ABOUT_VIEWS = 512

# (post index, voters)
VOTES = [
    (0, ["sample-priya", "sample-jordan", "sample-mei", "sample-sam"]),
    (1, ["sample-alex", "sample-mei"]),
    (2, ["sample-alex", "sample-sam", "sample-mei"]),
    (4, ["sample-priya"]),
    (6, ["sample-alex", "sample-mei"]),
    (8, ["sample-priya", "sample-jordan", "sample-mei", "sample-sam"]),
]


def _new_post(user: User, section: str, text: str, at: datetime, **extra) -> CommunityPost:
    return CommunityPost(
        user_id=user.id, section=section, title=_title_and_rest(text)[0], body=text,
        author_label=AUTHORS[user.username], created_at=at, updated_at=at, last_activity_at=at, **extra,
    )


def load_samples(engine: Engine, now: datetime | None = None) -> bool:
    """Adds the sample accounts, posts, replies and votes. False if they are already there."""
    now = now or datetime.now(timezone.utc)
    with Session(engine) as db:
        if db.scalar(select(User.id).where(User.username.in_(AUTHORS))) is not None:
            return False
        # Passwords nobody knows: these accounts only hold the samples.
        users = {name: User(username=name, password_hash=hash_password(secrets.token_urlsafe(24))) for name in AUTHORS}
        db.add_all(users.values())
        db.flush()

        posts = [
            _new_post(users[author], section, text, now - timedelta(days=days_ago, hours=i), view_count=VIEWS[i])
            for i, (author, days_ago, section, text) in enumerate(POSTS)
        ]
        about = _new_post(users["sample-moderator"], "experience", ABOUT, now - timedelta(days=30),
                          pinned=True, view_count=ABOUT_VIEWS)
        db.add_all([*posts, about])
        db.flush()

        for i, (post_index, author, text) in enumerate(COMMENTS):
            post = posts[post_index]
            at = post.created_at + timedelta(hours=3 + i)
            db.add(CommunityComment(post_id=post.id, user_id=users[author].id, body=text,
                                    author_label=AUTHORS[author], created_at=at))
            post.comment_count += 1
            post.last_activity_at = max(post.last_activity_at, at)
        for post_index, voters in VOTES:
            for name in voters:
                db.add(CommunityVote(post_id=posts[post_index].id, user_id=users[name].id))
            posts[post_index].vote_count += len(voters)
        db.commit()
    return True


def remove_samples(engine: Engine) -> int:
    """Removes the sample accounts and everything they posted. Returns how many accounts."""
    with Session(engine) as db:
        ids = list(db.scalars(select(User.id).where(User.username.in_(AUTHORS))))
        if not ids:
            return 0
        # Other people's votes and replies on sample posts go with them.
        post_ids = list(db.scalars(select(CommunityPost.id).where(CommunityPost.user_id.in_(ids))))
        for model in (CommunityVote, CommunityComment):
            db.execute(delete(model).where(model.post_id.in_(post_ids)))
            db.execute(delete(model).where(model.user_id.in_(ids)))
        db.execute(delete(CommunityPost).where(CommunityPost.id.in_(post_ids)))
        db.execute(delete(AuthSession).where(AuthSession.user_id.in_(ids)))
        db.execute(delete(User).where(User.id.in_(ids)))
        db.commit()
        return len(ids)


def main(argv: list[str]) -> None:
    from app.auth.legacy import drop_unused_legacy_tables
    from app.db import Base, engine  # the configured database (DATABASE_URL)
    from app.main import app  # noqa: F401  -- registers every table
    from app.migrations import add_missing_columns

    # The same preparation the backend does at startup.
    drop_unused_legacy_tables(engine)
    Base.metadata.create_all(bind=engine)
    add_missing_columns(engine)
    if "--remove" in argv:
        print(f"Removed {remove_samples(engine)} sample accounts and their posts.")
    elif load_samples(engine):
        print(f"Added {len(POSTS) + 1} sample posts (one pinned) by {len(AUTHORS)} sample accounts.")
    else:
        print("The sample posts are already there.")


if __name__ == "__main__":
    main(sys.argv[1:])

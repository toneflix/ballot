-- A member stands for an office at most once, so concurrent nomination closes can't add them twice.
CREATE UNIQUE INDEX candidates_office_member ON candidates (office_id, member_id) WHERE member_id IS NOT NULL;

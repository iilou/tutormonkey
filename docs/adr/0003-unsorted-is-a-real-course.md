# Unsorted is a real course

Documents that lose their course go to Unsorted, a row in `courses` marked `is_unsorted`, instead of having no course. Notes, chat scope and the Library can then rely on every document having a course, and `documents.course_id` can be required. The cost is a few guards that stop students from renaming, deleting or adding to it, and an exception to the rule that an empty course is deleted.

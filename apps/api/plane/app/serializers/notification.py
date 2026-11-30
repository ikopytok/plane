# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Module imports
from .base import BaseSerializer
from .user import UserLiteSerializer
from plane.db.models import Notification, UserNotificationPreference
from plane.utils.work_item_marks import marks_of

# Third Party imports
from rest_framework import serializers


class NotificationSerializer(BaseSerializer):
    triggered_by_details = UserLiteSerializer(read_only=True, source="triggered_by")
    is_inbox_issue = serializers.BooleanField(read_only=True)
    is_intake_issue = serializers.BooleanField(read_only=True)
    is_mentioned_notification = serializers.BooleanField(read_only=True)
    # the kind and product type of the work item, read now, so older notifications get the icon too
    issue_mark = serializers.SerializerMethodField()

    def get_issue_mark(self, obj):
        if not obj.entity_identifier:
            return None
        if "issue_marks" not in self.context:
            # every notification of the page at once
            page = self.parent.instance if self.parent is not None else [obj]
            self.context["issue_marks"] = marks_of([item.entity_identifier for item in page])
        return self.context["issue_marks"].get(str(obj.entity_identifier))

    class Meta:
        model = Notification
        fields = "__all__"


class UserNotificationPreferenceSerializer(BaseSerializer):
    class Meta:
        model = UserNotificationPreference
        fields = "__all__"
        read_only_fields = ["user", "workspace", "project", "created_by", "updated_by", "deleted_at"]

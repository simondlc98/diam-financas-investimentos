from rest_framework import serializers

from ...models import UserMessages


class ForumMessageSerializer(serializers.ModelSerializer):
    author = serializers.CharField(source="user.username", read_only=True)
    message = serializers.SerializerMethodField()
    text = serializers.CharField(
        write_only=True,
        trim_whitespace=True,
        max_length=2000,
    )

    class Meta:
        model = UserMessages
        fields = ["id", "author", "message", "text", "created_at"]
        read_only_fields = ["id", "author", "message", "created_at"]

    def get_message(self, instance):
            content = instance.content
            message = content.get("text", "") if isinstance(content, dict) else ""
            return message if isinstance(message, str) else ""

    def create(self, validated_data):
        text = validated_data.pop("text")
        return UserMessages.objects.create(
            user=validated_data["user"],
            message_type="forum",
            content={"text": text},
        )

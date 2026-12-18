from django.contrib.auth.models import User
from rest_framework.test import APITestCase

from core.models import UserMessages


class ForumMessageTests(APITestCase):
    url = "/api/forum/messages/"

    def setUp(self):
        self.author = User.objects.create_user(username="autor")
        self.reader = User.objects.create_user(username="leitor")

    def test_authenticated_users_share_and_create_messages(self):
        first = UserMessages.objects.create(
            user=self.author,
            message_type="forum",
            content={"text": "Primeira mensagem"},
        )
        self.client.force_authenticate(self.reader)
        listing = self.client.get(self.url)
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data["messages"][0]["author"], "autor")
        self.assertEqual(listing.data["messages"][0]["message"], "Primeira mensagem")

        created = self.client.post(
            self.url,
            {"text": "  Olá, comunidade!  ", "user": self.author.pk},
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data["author"], "leitor")
        self.assertEqual(created.data["message"], "Olá, comunidade!")

        self.assertEqual(UserMessages.objects.get(pk=first.pk).user, self.author)
        self.assertEqual(self.client.get(self.url).data["messages"][0]["id"], created.data["id"])

    def test_login_and_message_validation_are_required(self):
        self.assertIn(self.client.get(self.url).status_code, [401, 403])
        self.client.force_authenticate(self.author)
        for text in ("", "  ", "x" * 2001):
            with self.subTest(text_length=len(text)):
                response = self.client.post(self.url, {"text": text}, format="json")
                self.assertEqual(response.status_code, 400)

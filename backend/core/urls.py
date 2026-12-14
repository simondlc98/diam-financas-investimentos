from django.urls import path

from .views import dashboard_view, health, login_view, logout_view, me_view, register_view

urlpatterns = [
    path("health/", health, name="health"),
    path("auth/register/", register_view, name="auth-register"),
    path("auth/login/", login_view, name="auth-login"),
    path("auth/logout/", logout_view, name="auth-logout"),
    path("auth/me/", me_view, name="auth-me"),
    path("dashboard/", dashboard_view, name="dashboard"),
]

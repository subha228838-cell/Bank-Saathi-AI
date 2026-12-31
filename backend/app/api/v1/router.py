from fastapi import APIRouter

from app.api.v1 import admin, banks, chat, feedback, forms, health, languages, procedures, services, speech, staff

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(languages.router)
api_router.include_router(services.router)
api_router.include_router(banks.router)
api_router.include_router(procedures.router)
api_router.include_router(forms.router)
api_router.include_router(staff.router)
api_router.include_router(speech.router)
api_router.include_router(feedback.router)
api_router.include_router(admin.router)
api_router.include_router(chat.router)
